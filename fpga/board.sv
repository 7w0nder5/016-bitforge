// iCEBreaker v1.0e, 12 MHz. Acquire at clock rate, then drain the
// registered results over UART. No clock gating and no host pacing.
`default_nettype none
module board(input wire CLK, output wire TX);
  localparam integer N = 1024;
  localparam integer WIDTH = 32;
  localparam integer AW = $clog2(N);
  localparam [63:0] HEADER = "BF16v001";
  localparam [2:0] RESET=0, RUN=1, HEADER_LOAD=2, FETCH=3, LOAD=4, SEND=5;
  reg [2:0] phase = RESET;
  reg [AW-1:0] index = 0;
  reg [WIDTH-1:0] samples [0:N-1];
  reg [WIDTH-1:0] read_data;
  wire [WIDTH-1:0] result;
  wire valid;
  experiment dut(.clk(CLK), .run(phase == RUN), .valid(valid), .result(result));

  reg [63:0] word;
  reg [3:0] bytes_left;
  reg header_active;
  reg [3:0] tick, bit_index;
  reg tx_reg = 1;
  assign TX = tx_reg;

  always @(posedge CLK) begin
    read_data <= samples[index];
    case (phase)
      RESET: begin
        index <= 0;
        phase <= RUN;
      end
      RUN: if (valid) begin
        samples[index] <= result;
        index <= index + 1'b1;
        if (index == N-1) phase <= HEADER_LOAD;
      end
      HEADER_LOAD: begin
        word <= HEADER;
        header_active <= 1;
        bytes_left <= 8;
        tick <= 0;
        bit_index <= 0;
        phase <= SEND;
      end
      FETCH: phase <= LOAD;  // synchronous block RAM read
      LOAD: begin
        word <= result_word(read_data);
        header_active <= 0;
        bytes_left <= WIDTH/8;
        phase <= SEND;
      end
      SEND: begin
        // MSB byte first, LSB bit first within a byte, one start and one stop.
        case (bit_index)
          0: tx_reg <= 0;
          9: tx_reg <= 1;
          default: tx_reg <= word[55+bit_index];
        endcase
        tick <= tick == 11 ? 0 : tick + 1'b1;
        if (tick == 11) begin
          bit_index <= bit_index == 9 ? 0 : bit_index + 1'b1;
          if (bit_index == 9) begin
            word <= word << 8;
            bytes_left <= bytes_left - 1'b1;
            if (bytes_left == 1) begin
              if (!header_active) index <= index + 1'b1;
              phase <= (!header_active && index == N-1) ? RESET : FETCH;
            end
          end
        end
      end
      default: phase <= RESET;
    endcase
  end

  function automatic [63:0] result_word(input [WIDTH-1:0] value);
    result_word = {value, {(64-WIDTH){1'b0}}};
  endfunction
endmodule
`default_nettype wire
