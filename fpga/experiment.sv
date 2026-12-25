module experiment(input wire clk, input wire run, output wire valid, output wire [31:0] result);
  reg [9:0] code;
  reg [9:0] previous;
  wire [15:0] value;
  wire saturated;
  always @(posedge clk) begin
    code <= run ? code + 1'b1 : 0;
    previous <= code;
  end
  bit_corrector
    `include "weights.vh"
    converter(.clk(clk), .reset(!run), .valid(run), .code(code),
      .ready(valid), .value(value), .saturated(saturated));
  assign result = {5'b0, previous, saturated, value};
endmodule
