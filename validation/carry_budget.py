"""Check the entire 12-bit code space for each withheld-quarter lookup table."""
import json
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def testbench(report):
    slots, frac = report["slots"], report["fractionalBits"]
    width = frac + 5
    packed = slots * (width+4)
    lines = [f"""module tb;
    reg [11:0] code;
    reg [{packed-1}:0] entries;
    wire signed [{width-1}:0] prediction;
    wire hit;
    carry_predictor #(.SLOTS({slots}),.FRAC({frac})) dut(.*);
    reg [{width}:0] golden [0:16383];
    integer i;
    initial begin"""]
    tables = []
    for row in report["folds"]:
        items = row["table"]
        tags = {item["bit"]: item["code"] for item in items}
        if len(tags) != len(items) or len(items) > slots:
            raise ValueError("invalid table")
        data = 0
        for index in range(slots):
            tag, weight = (items[index]["bit"], items[index]["code"]) if index < len(items) else (15, 0)
            if not -(1 << (width-1)) <= weight < 1 << (width-1):
                raise ValueError("invalid fixed-point weight")
            data |= (tag << width | weight % (1 << width)) << (index*(width+4))
        expected = []
        for code in range(4096):
            # Independent arithmetic oracle. The all-ones code carries out.
            value = code+1
            bit = 0
            while value % 2 == 0:
                bit += 1
                value //= 2
            expected.append((int(bit in tags) << width) | tags.get(bit, 0) % (1 << width))
        tables.append(expected)
        q = row["quarter"]
        lines.append(f"""entries={packed}'h{data:x};
        for(i=0;i<4096;i=i+1) begin
          code=i; #1;
          if ({{hit,prediction}} !== golden[{q-1}*4096+i])
            $fatal(1,"quarter={q} code=%d",i);
        end""")
    lines.append(f"""$finish; end
    initial $readmemh("golden.hex", golden);
    endmodule""")
    return tables, "\n".join(lines)


def main():
    rows = json.loads(subprocess.check_output(["node", "cli.mjs", "pico-budget"], cwd=ROOT))
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp)
        for row in rows:
            if not row["slots"]:
                continue
            tables, source = testbench(row)
            (path/"tb.sv").write_text(source, encoding="utf8")
            (path/"golden.hex").write_text("".join(f"{w:x}\n" for table in tables for w in table), encoding="ascii")
            subprocess.run(["iverilog", "-g2012", "-s", "tb", "-o", "check.vvp",
                            ROOT/"rtl/carry_predictor.sv", "tb.sv"], cwd=path, check=True)
            subprocess.run(["vvp", "check.vvp"], cwd=path, check=True)
            print(row["slots"], row["fractionalBits"], "PASS", len(tables)*4096)


if __name__ == "__main__":
    main()
