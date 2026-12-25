// Bit-weighted digital reconstruction for project.mjs fitBits coefficients.
// C0 is the offset. C1..C14 follow input bits from MSB to LSB.
module bit_corrector_core #(
  parameter integer BITS=10,
  parameter integer OUT_FRAC=6,
  parameter integer COEFF_FRAC=12,
  parameter integer COEFF_WIDTH=24,
  parameter signed [COEFF_WIDTH-1:0] C0=0,
  parameter signed [COEFF_WIDTH-1:0] C1=0,
  parameter signed [COEFF_WIDTH-1:0] C2=0,
  parameter signed [COEFF_WIDTH-1:0] C3=0,
  parameter signed [COEFF_WIDTH-1:0] C4=0,
  parameter signed [COEFF_WIDTH-1:0] C5=0,
  parameter signed [COEFF_WIDTH-1:0] C6=0,
  parameter signed [COEFF_WIDTH-1:0] C7=0,
  parameter signed [COEFF_WIDTH-1:0] C8=0,
  parameter signed [COEFF_WIDTH-1:0] C9=0,
  parameter signed [COEFF_WIDTH-1:0] C10=0,
  parameter signed [COEFF_WIDTH-1:0] C11=0,
  parameter signed [COEFF_WIDTH-1:0] C12=0,
  parameter signed [COEFF_WIDTH-1:0] C13=0,
  parameter signed [COEFF_WIDTH-1:0] C14=0
) (
  input wire [BITS-1:0] code,
  output reg [BITS+OUT_FRAC-1:0] value,
  output reg saturated
);
  localparam integer OUTPUT_WIDTH=BITS+OUT_FRAC;
  localparam integer SHIFT=COEFF_FRAC-OUT_FRAC;
  localparam integer BASE_WIDTH=BITS+COEFF_FRAC+3;
  localparam integer SUM_WIDTH=COEFF_WIDTH+5;
  localparam integer ACC_WIDTH=(BASE_WIDTH>SUM_WIDTH) ? BASE_WIDTH : SUM_WIDTH;
  localparam signed [ACC_WIDTH-1:0] MAX_VALUE=(1<<OUTPUT_WIDTH)-1;
  reg signed [ACC_WIDTH-1:0] accumulator;
  reg signed [ACC_WIDTH-1:0] rounded;
  reg signed [ACC_WIDTH-1:0] weight;
  integer i;

  function signed [COEFF_WIDTH-1:0] coefficient;
    input integer index;
    begin
      case (index)
        0: coefficient=C0;
        1: coefficient=C1;
        2: coefficient=C2;
        3: coefficient=C3;
        4: coefficient=C4;
        5: coefficient=C5;
        6: coefficient=C6;
        7: coefficient=C7;
        8: coefficient=C8;
        9: coefficient=C9;
        10: coefficient=C10;
        11: coefficient=C11;
        12: coefficient=C12;
        13: coefficient=C13;
        14: coefficient=C14;
        default: coefficient=0;
      endcase
    end
  endfunction

  always @* begin
    accumulator=$signed({1'b0,code});
    accumulator=(accumulator<<<COEFF_FRAC)+(1<<(COEFF_FRAC-1));
    accumulator=accumulator+coefficient(0);
    for (i=0;i<BITS;i=i+1) begin
      // Widen before negating so the most negative coefficient also fits.
      // Selecting a constant signed term exposes one reduction tree to synthesis.
      weight=coefficient(i+1);
      accumulator=accumulator+(code[BITS-1-i] ? weight : -weight);
    end
    if (SHIFT>0) rounded=(accumulator+(1<<(SHIFT-1)))>>>SHIFT;
    else rounded=accumulator;
    saturated=1'b0;
    if (rounded<0) begin
      value={OUTPUT_WIDTH{1'b0}};
      saturated=1'b1;
    end else if (rounded>MAX_VALUE) begin
      value={OUTPUT_WIDTH{1'b1}};
      saturated=1'b1;
    end else value=rounded[OUTPUT_WIDTH-1:0];
  end
endmodule

module bit_corrector #(
  parameter integer BITS=10,
  parameter integer OUT_FRAC=6,
  parameter integer COEFF_FRAC=12,
  parameter integer COEFF_WIDTH=24,
  parameter signed [COEFF_WIDTH-1:0] C0=0,
  parameter signed [COEFF_WIDTH-1:0] C1=0,
  parameter signed [COEFF_WIDTH-1:0] C2=0,
  parameter signed [COEFF_WIDTH-1:0] C3=0,
  parameter signed [COEFF_WIDTH-1:0] C4=0,
  parameter signed [COEFF_WIDTH-1:0] C5=0,
  parameter signed [COEFF_WIDTH-1:0] C6=0,
  parameter signed [COEFF_WIDTH-1:0] C7=0,
  parameter signed [COEFF_WIDTH-1:0] C8=0,
  parameter signed [COEFF_WIDTH-1:0] C9=0,
  parameter signed [COEFF_WIDTH-1:0] C10=0,
  parameter signed [COEFF_WIDTH-1:0] C11=0,
  parameter signed [COEFF_WIDTH-1:0] C12=0,
  parameter signed [COEFF_WIDTH-1:0] C13=0,
  parameter signed [COEFF_WIDTH-1:0] C14=0
) (
  input wire clk,
  input wire reset,
  input wire valid,
  input wire [BITS-1:0] code,
  output reg ready,
  output reg [BITS+OUT_FRAC-1:0] value,
  output reg saturated
);
  wire [BITS+OUT_FRAC-1:0] next_value;
  wire next_saturated;
  bit_corrector_core #(
    .BITS(BITS),.OUT_FRAC(OUT_FRAC),.COEFF_FRAC(COEFF_FRAC),.COEFF_WIDTH(COEFF_WIDTH),
    .C0(C0),.C1(C1),.C2(C2),.C3(C3),.C4(C4),.C5(C5),.C6(C6),.C7(C7),
    .C8(C8),.C9(C9),.C10(C10),.C11(C11),.C12(C12),.C13(C13),.C14(C14)
  ) core (.code(code),.value(next_value),.saturated(next_saturated));
  always @(posedge clk) begin
    if (reset) begin
      ready<=1'b0;
      value<={BITS+OUT_FRAC{1'b0}};
      saturated<=1'b0;
    end else begin
      ready<=valid;
      if (valid) begin
        value<=next_value;
        saturated<=next_saturated;
      end
    end
  end
endmodule
