// Single-ended SAR sequencer. The analog sample must remain held while busy.
// Compare high means Vin >= trial threshold. All inputs synchronous to clk.
module sar_control #(parameter BITS=10) (
  input wire clk, reset, start, compare,
  output reg busy, valid,
  output reg [BITS-1:0] trial, code
);
  localparam [BITS-1:0] MSB = {1'b1, {(BITS-1){1'b0}}};
  reg [BITS-1:0] mask;
  wire [BITS-1:0] accepted = compare ? trial : (trial & ~mask);
  always @(posedge clk) begin
    if (reset) begin
      busy <= 0;
      valid <= 0;
      mask <= 0;
      code <= 0;
      trial <= 0;
    end else begin
      valid <= 0;
      if (!busy) begin
        if (start) begin
          busy <= 1;
          mask <= MSB;
          trial <= MSB;
        end
      end else begin
        mask <= mask >> 1;
        trial <= accepted | (mask >> 1);
        if (mask[0]) begin
          code <= accepted;
          valid <= 1;
          busy <= 0;
        end
      end
    end
  end
endmodule
