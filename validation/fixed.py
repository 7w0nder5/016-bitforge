"""Bit-exact fixed-point and synthesis checks using the bundled YoWASP Yosys."""
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT=Path(__file__).resolve().parents[1]
YOSYS='yowasp-yosys'
PROJECT=ROOT/'examples/gradient.json'

def command(args,cwd=ROOT,env=None):
    result=subprocess.run(args,cwd=cwd,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    if result.returncode:
        raise RuntimeError(result.stdout[-4000:])
    return result.stdout

def yosys(work,script,environment):
    return command([str(YOSYS),'-p',script],work,environment)

def fixed_report():
    output=command(['node','tools/fixed.mjs',str(PROJECT),'report'])
    return json.loads(output)

def python_words(report):
    bits=report['bits']
    scale=1<<report['coefficientFractionBits']
    shift=report['coefficientFractionBits']-report['outputFractionBits']
    maximum=(1<<report['outputWidth'])-1
    words=[]
    flags=[]
    for code in range(1<<bits):
        accumulator=code*scale+scale//2+report['quantized'][0]
        for index,coefficient in enumerate(report['quantized'][1:]):
            mask=(1<<bits)>>(index+1)
            accumulator+=coefficient if code&mask else -coefficient
        rounded=(accumulator+(1<<(shift-1)))//(1<<shift) if shift else accumulator
        word=min(maximum,max(0,rounded))
        words.append(word)
        flags.append(int(word!=rounded))
    return words,flags

def statistics(path,module):
    data=json.loads(path.read_text(encoding='utf8'))
    stats=data['modules']['\\'+module]
    return {'cells':stats['num_cells'],'cellTypes':stats['num_cells_by_type'],
            'wireBits':stats['num_wire_bits']}

def parameter_text(bits,out_frac,coefficient_frac,coefficient_width,quantized):
    values=list(quantized)+[0]*(15-len(quantized))
    literal=lambda value: f"-{coefficient_width}'sd{-value}" if value<0 else f"{coefficient_width}'sd{value}"
    entries=[f'.BITS({bits})',f'.OUT_FRAC({out_frac})',f'.COEFF_FRAC({coefficient_frac})',f'.COEFF_WIDTH({coefficient_width})']
    entries.extend(f'.C{index}({literal(value)})' for index,value in enumerate(values))
    return '#(\n  '+',\n  '.join(entries)+'\n)'

def prove_table(work,environment,name,bits,output_width,parameters,words,flags):
    width=output_width+1
    digits=math.ceil(width/4)
    memory=name+'.mem'
    expected='\n'.join(format((flag<<output_width)|word,f'0{digits}x') for word,flag in zip(words,flags))+'\n'
    (work/memory).write_text(expected,encoding='ascii')
    checker=f'''module {name}(input wire [{bits-1}:0] code,output wire mismatch);
wire [{output_width-1}:0] value;
wire saturated;
reg [{output_width}:0] expected [0:{len(words)-1}];
initial $readmemh("{memory}",expected);
bit_corrector_core {parameters} dut(.code(code),.value(value),.saturated(saturated));
assign mismatch={{saturated,value}}!=expected[code];
endmodule
'''
    file=name+'.v'
    (work/file).write_text(checker,encoding='ascii')
    proof=yosys(work,f'read_verilog bit_corrector.v {file}; prep -top {name} -flatten; memory_map; opt; sat -prove mismatch 0 -verify',environment)
    assert 'SAT proof finished - no model found: SUCCESS!' in proof

def check():
    yosys_path=shutil.which(YOSYS)
    if not yosys_path:
        raise RuntimeError('yowasp-yosys must be available on PATH')
    report=fixed_report()
    words,flags=python_words(report)
    assert words==report['words']
    assert flags==report['saturated']
    output_dir=ROOT/'out'
    output_dir.mkdir(exist_ok=True)
    cache=output_dir/'yowasp-cache'
    cache.mkdir(exist_ok=True)
    environment=os.environ.copy()
    environment['YOWASP_CACHE_DIR']=str(cache)
    with tempfile.TemporaryDirectory(dir=output_dir) as folder_name:
        work=Path(folder_name)
        (work/'bit_corrector.v').write_bytes((ROOT/'rtl/bit_corrector.v').read_bytes())
        (work/'reconstruct.v').write_bytes((ROOT/'rtl/reconstruct.v').read_bytes())
        parameters=report['verilogParameters']
        prove_table(work,environment,'check_fixed',report['bits'],report['outputWidth'],parameters,words,flags)
        formal_codes=len(words)
        for name,offset in [('check_lower',-160),('check_upper',160)]:
            edge_parameters=parameter_text(3,2,3,16,[offset,0,0,0])
            edge_words=[]
            edge_flags=[]
            for code in range(8):
                accumulator=code*8+4+offset
                rounded=(accumulator+1)//2
                word=min(31,max(0,rounded))
                edge_words.append(word)
                edge_flags.append(int(word!=rounded))
            prove_table(work,environment,name,3,5,edge_parameters,edge_words,edge_flags)
            formal_codes+=len(edge_words)
        stream=f'''module check_stream(input wire clk,reset,valid,input wire [{report['bits']-1}:0] code,output wire mismatch);
wire ready,saturated;
wire [{report['outputWidth']-1}:0] value;
reg expected_ready,expected_saturated;
reg [{report['outputWidth']-1}:0] expected_value;
reg [{report['outputWidth']}:0] table [0:{report['size']-1}];
initial $readmemh("check_fixed.mem",table);
bit_corrector {parameters} dut(.clk(clk),.reset(reset),.valid(valid),.code(code),.ready(ready),.value(value),.saturated(saturated));
always @(posedge clk) begin
  if (reset) begin expected_ready<=0; expected_value<=0; expected_saturated<=0; end
  else begin
    expected_ready<=valid;
    if (valid) begin expected_value<=table[code][{report['outputWidth']-1}:0]; expected_saturated<=table[code][{report['outputWidth']}]; end
  end
end
assign mismatch=(ready!=expected_ready)||(ready&&((value!=expected_value)||(saturated!=expected_saturated)));
endmodule
'''
        (work/'check_stream.v').write_text(stream,encoding='ascii')
        stream_proof=yosys(work,'read_verilog bit_corrector.v check_stream.v; prep -top check_stream -flatten; memory_map; opt; sat -seq 6 -set-init-zero -prove mismatch 0 -verify',environment)
        assert 'SAT proof finished - no model found: SUCCESS!' in stream_proof
        wrapper=f'''module fixed_top(input wire clk,reset,valid,input wire [{report['bits']-1}:0] code,output wire ready,output wire [{report['outputWidth']-1}:0] value,output wire saturated);
bit_corrector {parameters} dut(.clk(clk),.reset(reset),.valid(valid),.code(code),.ready(ready),.value(value),.saturated(saturated));
endmodule
'''
        (work/'fixed_top.v').write_text(wrapper,encoding='ascii')
        rom_words=[]
        output_scale=1<<report['outputFractionBits']
        maximum=(1<<report['outputWidth'])-1
        for code in range(report['size']):
            value=code+.5+report['coefficients'][0]
            for index,coefficient in enumerate(report['coefficients'][1:]):
                value+=coefficient if code&((1<<report['bits'])>>(index+1)) else -coefficient
            rounded=math.floor(value*output_scale+.5)
            rom_words.append(min(maximum,max(0,rounded)))
        rom_digits=math.ceil(report['outputWidth']/4)
        (work/'centers.mem').write_text('\n'.join(format(value,f'0{rom_digits}x') for value in rom_words)+'\n',encoding='ascii')
        yosys(work,'read_verilog bit_corrector.v fixed_top.v; synth -top fixed_top -flatten; tee -o fixed-stat.json stat -json',environment)
        yosys(work,'read_verilog reconstruct.v; synth -top reconstruct -flatten; tee -o rom-stat.json stat -json',environment)
        mapped={'weighted':statistics(work/'fixed-stat.json','fixed_top'),
                'rom':statistics(work/'rom-stat.json','reconstruct')}
    version=command([YOSYS,'-V'],env=environment).splitlines()[0]
    result={'format':'bitforge.fixed.validation.v1','yosys':version,'project':'examples/gradient.json',
            'bitExactCodes':formal_codes,'pythonJavascriptDisagreements':0,'formalProof':True,
            'streamProofCycles':6,'formalConfigurations':3,
            'configurationStorage':{'romBits':report['comparison']['romStorageBits'],
                'weightedBits':report['comparison']['weightedStorageBits'],
                'reduction':report['comparison']['storageReduction']},
            'error':{key:report['comparison'][key] for key in ['fixedRms','fixedPeak','romRms','romPeak','disagreements','fixedSaturated','romSaturated']},
            'mappedGeneric':mapped}
    (ROOT/'validation/fixed.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf8')
    print(json.dumps(result,indent=2))

if __name__=='__main__':
    check()
