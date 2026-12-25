"""Generate a replay, run digital checks and compare a raw UART capture."""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
HEADER = b"BF16v001"
COUNT = 1024
STRIDE = 4
CORE = "bit_corrector.v"


def compare(expected, observed):
    if len(expected) != 8 + COUNT * STRIDE or expected[:8] != HEADER:
        raise ValueError("Wrong reference length or project header")
    if len(observed) != len(expected):
        raise ValueError(f"Expected {len(expected)} bytes, received {len(observed)}")
    if observed[:8] != HEADER:
        raise ValueError("Unexpected project or frame version")
    failures = []
    for pos in range(8, len(expected), STRIDE):
        want, got = expected[pos:pos+STRIDE], observed[pos:pos+STRIDE]
        if want != got:
            failures.append(((pos-8)//STRIDE, want.hex(), got.hex()))
    if failures:
        index, want, got = failures[0]
        raise ValueError(f"{len(failures)} mismatches. Record {index}: expected {want}, received {got}")
    return {"records": COUNT, "mismatches": 0,
            "frameSha256": hashlib.sha256(observed).hexdigest()}


def prepare(folder):
    folder.mkdir(parents=True, exist_ok=False)
    for name in ("board.sv", "board_tb.sv", "experiment.sv", "icebreaker.pcf"):
        shutil.copyfile(HERE / name, folder / name)
    shutil.copyfile(HERE.parent / "rtl" / CORE, folder / CORE)
    subprocess.run(["node", HERE / "generate.mjs"], cwd=folder, check=True)


def simulate(folder, gates=False):
    work = folder / "gates" if gates else folder
    work.mkdir(exist_ok=True)
    if gates:
        share = os.environ.get("YOSYS_DATDIR")
        if not share:
            share = subprocess.check_output(["yosys-config", "--datdir"], text=True).strip()
        files = ["-DNO_ICE40_DEFAULT_ASSIGNMENTS", Path(share) / "ice40/cells_sim.v", "netlist.v"]
    else:
        files = [CORE, "experiment.sv", "board.sv"]
    subprocess.run(["iverilog", "-g2012", "-s", "board_tb", "-o", "test.vvp",
                    *files, folder / "board_tb.sv"], cwd=work, check=True)
    subprocess.run(["vvp", "test.vvp"], cwd=work, check=True)
    data = (work / "simulation.bin").read_bytes()
    if data[-8:] != HEADER:
        raise ValueError("Missing next frame after first capture")
    result = compare((folder / "expected.bin").read_bytes(), data[:-8])
    print("Post-synthesis simulation" if gates else "RTL simulation", result)


def synthesize(folder):
    (folder / "gates").mkdir(exist_ok=True)
    script = (f"read_verilog -sv {CORE} experiment.sv board.sv; "
              "synth_ice40 -top board -json design.json; "
              "write_verilog -noattr gates/netlist.v")
    subprocess.run(["yosys", "-ql", "build.log", "-p", script], cwd=folder, check=True)


def route(folder, yowasp):
    prefix = "yowasp-" if yowasp else ""
    subprocess.run([prefix + "nextpnr-ice40", "--up5k", "--package", "sg48", "--pcf", "icebreaker.pcf",
                    "--json", "design.json", "--asc", "design.asc", "--freq", "12",
                    "--seed", "1", "--report", "route.json"], cwd=folder, check=True)
    timing = json.loads((folder / "route.json").read_bytes())
    clocks = list(timing["fmax"].values())
    if len(clocks) != 1 or clocks[0]["constraint"] != 12 or not clocks[0]["achieved"] >= 12:
        raise ValueError("Require one clock meeting 12 MHz")
    subprocess.run([prefix + "icepack", "design.asc", "design.bin"], cwd=folder, check=True)


def capture(port, destination):
    # This optional host operation is never used by simulation or CI.
    import serial
    with serial.Serial(port, 1_000_000, timeout=3) as uart:
        size = COUNT * STRIDE
        prefix = uart.read_until(HEADER, size=size+16)
        if not prefix.endswith(HEADER):
            raise ValueError("No project header received")
        raw = uart.read(size + 8)
        if len(raw) != size + 8 or raw[-8:] != HEADER:
            raise ValueError("Missing bytes or lost frame boundary")
    with destination.open("xb") as out:
        out.write(HEADER + raw[:-8])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    init = commands.add_parser("prepare")
    init.add_argument("folder", type=Path)
    for name in ("rtl", "synth", "gates", "route"):
        step = commands.add_parser(name)
        step.add_argument("folder", type=Path)
        if name == "route":
            step.add_argument("--yowasp", action="store_true")
    for name in ("compare", "capture"):
        sub = commands.add_parser(name)
        sub.add_argument("folder", type=Path)
        sub.add_argument("file", type=Path)
        if name == "capture":
            sub.add_argument("--port", required=True)
    args = parser.parse_args()
    folder = args.folder.resolve()
    if args.command == "prepare":
        prepare(folder)
    elif args.command in ("rtl", "gates"):
        simulate(folder, args.command == "gates")
    elif args.command == "synth":
        synthesize(folder)
    elif args.command == "route":
        route(folder, args.yowasp)
    else:
        if args.command == "capture":
            capture(args.port, args.file)
        print("Byte comparison only. Origin unverified.",
              compare((folder / "expected.bin").read_bytes(), args.file.read_bytes()))


if __name__ == "__main__":
    main()
