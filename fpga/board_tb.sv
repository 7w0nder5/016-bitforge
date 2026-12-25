// Decode the physical TX pin only. Sample at the centre of each UART bit.
`timescale 1ns/1ps
module board_tb;
  reg clk = 0;
  wire tx;
  board dut(.CLK(clk), .TX(tx));
  always #41.667 clk = ~clk;
  integer fd, i, k;
  reg [7:0] value;
  localparam integer FRAME_BYTES = 4104;
  initial begin
    fd = $fopen("simulation.bin", "wb");
    if (!fd) $fatal(1, "cannot create UART capture");
    for (i=0; i<FRAME_BYTES+8; i=i+1) begin
      @(negedge tx);
      repeat (6) @(posedge clk);
      if (tx !== 0) $fatal(1, "bad start");
      for (k=0; k<8; k=k+1) begin
        repeat (12) @(posedge clk);
        value[k] = tx;
      end
      repeat (12) @(posedge clk);
      if (tx !== 1 || ^value === 1'bx) $fatal(1, "unknown data or bad stop");
      $fwrite(fd, "%c", value);
    end
    $fclose(fd);
    $finish;
  end
  initial begin
    repeat (FRAME_BYTES*130 + 12000) @(posedge clk);
    $fatal(1, "UART timeout");
  end
endmodule
