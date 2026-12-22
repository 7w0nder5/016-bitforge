// Cycle-accurate co-simulation. No analog solver or timing libraries required.
`timescale 1ns/1ps
module bench #(parameter BITS=10);
  localparam SIZE=1<<BITS;
  reg clk=0, reset=1, start=0, compare=0;
  wire busy, valid, lut_ready, fixed_ready, saturated;
  wire [BITS-1:0] trial, code;
  wire [BITS+5:0] lut_data, fixed_data;
  sar_control #(.BITS(BITS)) control(clk,reset,start,compare,busy,valid,trial,code);
  reconstruct #(.BITS(BITS)) lookup(clk,reset,valid,code,lut_ready,lut_data);
  bit_corrector
  `include "params.vh"
  weighted(clk,reset,valid,code,fixed_ready,fixed_data,saturated);
  reg [BITS+5:0] centers [0:SIZE-1];
  reg [BITS+6:0] corrected [0:SIZE-1];
  real weight[0:BITS-1];
  real offset, memory, vin, dac, target, threshold;
  integer dev, stream, f, k, j, n, goal, previous, cycles=0, accepts=0;
  always #5 clk=~clk;
  task tick;
    begin
      @(posedge clk);
      #1;
      cycles=cycles+1;
      if (cycles<6*(BITS+1))
        $fdisplay(f,"%0d,%0d,%0d,%0d,%0d,%0d,%0d,%0d,%0d,%0d,%0d,%0d", cycles,
          reset,start,compare,busy,valid,trial,code,fixed_ready,fixed_ready?fixed_data:0,
          lut_ready,lut_ready?lut_data:0);
    end
  endtask
  task check_pipeline;
    begin
      if (previous>=0) begin
        if (lut_ready!==1 || fixed_ready!==1) $fatal(1,"missing ready");
        if (lut_data!==centers[previous]) $fatal(1,"ROM mismatch at %0d",previous);
        if ({saturated,fixed_data}!==corrected[previous]) $fatal(1,"fixed mismatch at %0d",previous);
        accepts=accepts+1;
      end else if (lut_ready!==0 || fixed_ready!==0) $fatal(1,"phantom result");
    end
  endtask
  initial begin
    f=$fopen("trace.csv","w");
    $fdisplay(f,"cycle,reset,start,compare,busy,valid,trial,code,fixedReady,fixedWord,romReady,romWord");
    $readmemh("centers.mem",centers);
    $readmemh("weighted.mem",corrected);
    dev=$fopen("device.txt","r");
    if ($fscanf(dev,"%f %f",offset,memory)!=2) $fatal(1,"device header");
    for (j=0;j<BITS;j=j+1)
      if ($fscanf(dev,"%f",weight[j])!=1) $fatal(1,"device weights");
    stream=$fopen("analog.txt","r");
    previous=-1;
    tick;
    start=1; reset=0; tick;
    compare=1; tick;
    reset=1; tick;
    if ({busy,valid,lut_ready,fixed_ready,code,trial}!==0) $fatal(1,"abort did not clear");
    reset=0;
    // First 512 physical trials use the analog model. Then exercise every
    // word through an ideal comparator so no missing code can hide a defect.
    for (n=0;n<SIZE+512;n=n+1) begin
      if (n<512) begin
        if ($fscanf(stream,"%f %d",vin,goal)!=2) $fatal(1,"capture input");
      end else goal=n-512;
      start=1; compare=0; tick;
      check_pipeline;
      if (busy!==1 || valid!==0) $fatal(1,"start handshake");
      dac=0;
      for (k=BITS-1;k>=0;k=k-1) begin
        if (trial!==(((goal>>(k+1))<<(k+1)) | (1<<k))) $fatal(1,"trial bit %0d",k);
        target=0;
        for (j=0;j<BITS;j=j+1)
          if (trial[j]) target=target+weight[BITS-1-j];
        dac=memory*dac+(1.0-memory)*target;
        threshold=dac+offset;
        compare=(n<512)?(vin>=threshold):(trial<=goal);
        start=(k==1);
        tick;
        if (lut_ready!==0 || fixed_ready!==0) $fatal(1,"unexpected ready");
        if (busy!==(k!=0) || valid!==(k==0)) $fatal(1,"timing at %0d",k);
      end
      if (code!==goal || trial!==goal) $fatal(1,"conversion %0d expected %0d got %0d",n,goal,code);
      previous=goal;
    end
    start=0; tick;
    check_pipeline;
    if (valid!==0 || busy!==0 || accepts!=SIZE+512) $fatal(1,"final count");
    $fclose(f);
    $display("PASS %0d %0d %0d",BITS,cycles,accepts);
    $finish;
  end
endmodule
