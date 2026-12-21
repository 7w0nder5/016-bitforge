// Synchronous ROM. Use the matching bit depth for the exported centers.mem.
// Output is in ideal LSB with six fractional bits.
module reconstruct #(parameter BITS=10) (
  input wire clk, reset, valid,
  input wire [BITS-1:0] code,
  output reg ready,
  output reg [BITS+5:0] value
);
  reg [BITS+5:0] rom [0:(1<<BITS)-1];
  initial $readmemh("centers.mem", rom);
  always @(posedge clk) begin
    ready <= !reset && valid;
    if (valid) value <= rom[code];
  end
endmodule
