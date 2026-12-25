# BitForge · iCEBreaker v1.0e · ADC 校正器

**离线实现，未烧录、未上板。** [实现记录](implementation.json)包含输入文件摘要、串口帧与位流摘要。器件为 iCE40UP5K-SG48，时钟 12 MHz。按 [IceStorm 的参考约束](https://github.com/YosysHQ/icestorm/blob/main/examples/icebreaker/icebreaker.pcf)只接入 CLK 35 和 TX 9。板卡版本和接线必须先与实物核对。

枚举 10 位输入的全部 1,024 个数字码。系数由 gradient 仿真工程生成。每条 32 位，位 26–17 为输入码，位 16 为饱和标记，位 15–0 为 Q10.6 校正字。未连接模拟输入、比较器或参考电压。

原版逐位选择加法或减法，布线估计 9.21 MHz，未达 12 MHz。将有符号系数先扩位，再选择正负权重，综合器可并行归并各项。同一种子下整板逻辑单元从 989 降至 506，布线估计升至 17.99 MHz。单独校正器的通用门映射反而从 550 增至 582。两套计数的目标器件和设计范围不同。

| 目标频率 | 布线后静态估计 | 逻辑单元 | 4 Kbit RAM | 串口记录 |
| --- | --- | --- | --- | --- |
| 12 MHz | 17.99 MHz | 506 / 5280 | 8 / 30 | 1024 |

**Offline implementation. No physical board was programmed or measured.** Frequency is a static timing estimate for the selected part and seed. RTL and synthesized functional simulations do not include routed delays.

The on-chip counter visits all 1,024 digital input codes. Coefficients come from the gradient simulation. Each 32-bit word holds the input in bits 26–17, saturation in bit 16 and the Q10.6 result in bits 15–0. This checks digital correction only.

Selecting a widened signed addend before accumulation lets synthesis balance the sum. With the same placement seed the full board design went from 989 to 506 logic cells and from 9.21 to 17.99 MHz estimated. Generic gate mapping of the isolated core rose from 550 to 582 cells.

## 复现 / Reproduce

从仓库根目录执行，使用新的输出目录。Node.js 22 或 24、Python 3.11+、Icarus Verilog 12、Yosys 0.33、nextpnr-ice40 0.11.1 和 IceStorm。若未安装 yosys-config，可将 YOSYS_DATDIR 指向包含 ice40/cells_sim.v 的 Yosys 数据目录。本站记录使用 YoWASP nextpnr 和 icepack，在 route 后加 `--yowasp`。使用原生工具时省略此选项。

Run from the repository root with a new build directory. Set YOSYS_DATDIR to the Yosys data directory if yosys-config is unavailable. Omit `--yowasp` for native nextpnr and icepack.

~~~sh
python -B fpga/test_bench.py
python -B fpga/bench.py prepare out/ice
python -B fpga/bench.py rtl out/ice
python -B fpga/bench.py synth out/ice
python -B fpga/bench.py gates out/ice
python -B fpga/bench.py route out/ice --yowasp
~~~

软件预期值仅交给主机端核对。测试台从 TX 线上按位解码，比较首帧全部 1024 条记录，再检查下一帧的帧头。RTL 与综合后仿真均保留额外 8 字节帧头。位流在 `out/ice/design.bin`，布线报告在 `out/ice/route.json`。生成命令不会连接设备。

The testbench decodes TX at the centre of each bit and checks a full frame followed by the next header. The FPGA design never reads expected.bin. The build writes design.bin and route.json without accessing hardware.

## 后续实物核对 / Future bench check

实物验证需要确认板卡版本、电源和约束，按板卡官方流程载入位流，再从实际串口读回。安装 pyserial 后，使用 `python -B fpga/bench.py capture out/ice capture.bin --port PORT`，PORT 替换为实际端口。保留板卡版本、工具版本、位流摘要、原始文件和采集时间。捕获不会覆盖已有文件。已保存的单帧用 `python -B fpga/bench.py compare out/ice capture.bin` 复核。文件一致只证明内容相符，不能认证来源。

UART uses 1,000,000 baud, 8N1, header `BF16v001`, then 1024 big-endian records of 4 bytes each. Bytes travel least significant bit first. Capture synchronizes on a header and checks the next boundary, then saves just one frame. Preserve the raw bytes and acquisition metadata independently. A match cannot authenticate the source. No capture from a physical board is included.
