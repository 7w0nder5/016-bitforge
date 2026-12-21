// Independent specification: queue one comparison result per busy cycle,
// and count how many digits still have to be appended.
module check_control #(parameter BITS=10) (
  input wire clk, reset, start, compare,
  output wire mismatch
);
  wire busy, valid;
  wire [BITS-1:0] trial, code;
  sar_control #(.BITS(BITS)) dut(clk,reset,start,compare,busy,valid,trial,code);
  reg [4:0] left;
  reg [BITS-1:0] word, result;
  reg done;
  wire [BITS-1:0] spec_trial = (word << left) | (1 << (left-1));
  always @(posedge clk) begin
    if (reset) begin
      left <= 0;
      word <= 0;
      done <= 0;
      result <= 0;
    end else begin
      done <= (left == 1);
      if (left != 0) begin
        word <= {word[BITS-2:0],compare};
        left <= left-1;
        if (left == 1) result <= {word[BITS-2:0],compare};
      end else if (start) begin
        word <= 0;
        left <= BITS;
      end
    end
  end
  assign mismatch = (busy != (left != 0)) || (valid != done) ||
                    (code != result) || (busy && trial != spec_trial);
endmodule
