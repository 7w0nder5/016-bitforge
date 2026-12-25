// Combinational DNL predictor. Each slot holds a signed weight in its
// low bits and a 4-bit carry index above it. Tag 15 disables a slot.
// The caller supplies distinct enabled tags. No update to the ADC code.
module carry_predictor #(
  parameter integer SLOTS=8,
  parameter integer FRAC=8
)(
  input wire [11:0] code,
  input wire [SLOTS*(9+FRAC)-1:0] entries,
  output reg signed [4+FRAC:0] prediction,
  output reg hit
);
  localparam integer W=5+FRAC;
  // The first zero of code becomes the first one of code+1.
  wire [11:0] mask=(~code) & (code+12'd1);
  integer i;
  reg [3:0] tag;
  always @* begin
    prediction=0;
    hit=0;
    for (i=0; i<SLOTS; i=i+1) begin
      tag=entries[i*(W+4)+W +: 4];
      if (tag<12 && mask[tag]) begin
        prediction=entries[i*(W+4) +: W];
        hit=1;
      end
    end
  end
endmodule
