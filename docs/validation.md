# 数值与工程验证

## 从源码复查

在仓库根目录使用 Node.js 22 或以上版本。生成示例、构建离线网页、运行回归测试以及执行短测均不需要安装 npm 依赖。批次实验重新枚举 1,990,656 组设置，耗时取决于机器。

```sh
node tools/study.mjs
node tools/campaign.mjs
node tools/layout-data.mjs validation/layout/plans.json validation/layout/report.json
node tools/examples.mjs
node tools/build.mjs
node --test
node validation/audit.mjs
node validation/endurance.mjs --batches 10
node validation/check.mjs validation/seven-hours
```

[系统测试](../tests/system.test.mjs) 覆盖 3–14 位理想边界、不可达码、镜像配对、阈值移出量程、秩亏校准、CSV 和定点输出。另用相干双音构造已知 40 dB 的功率差，三种窗下绝对误差均小于 0.01 dB。测试同时覆盖[直方图](../tests/density.test.mjs)和[频谱](../tests/spectrum.test.mjs)。

## 独立复算

`python validation/reference.py` 需要 Python 3、NumPy 和 Node.js。[复算记录](../validation/reference.json) 对五个工程的 5,120 个码逐一固定决策位，从各次比较的不等式独立求上下界。它复用了导出的阵列权重，没有复算单元位置误差。与递归求解器比较，码宽最大差异约 2.27×10⁻¹³ LSB。

对默认配对表，用增广矩阵最小二乘替代正规方程，回归系数最大差异约 6.88×10⁻¹⁵。用 NumPy 实数 FFT 对默认相干码流重新分配基波、二到五次谐波、最大杂散和噪声功率，四个动态指标最大差异约 2.13×10⁻¹⁴ dB。这些数字描述实现的一致性，未包含测量不确定度。

## 交叉检查与批次验证

- [逐片区间](probing.md)用 `python validation/intervals.py` 复算。SciPy/HiGHS 在六组各 14,322 行记录上给出的边界与最小评分均与 JavaScript 一致。[记录](../validation/intervals.json)。
- [RC 瞬态](rc.md)用 `python validation/rc.py` 将顶板作为独立状态，积分供电电流，核对 6,144 个码宽和两类能量指标。
- [孔径与比较噪声](aperture.md)有单独的 30 分钟运行记录。该实验使用精确中心表和 0.5 bit 跌落标准。网页的噪声扫描改用逐位回归表和 1 bit 跌落标准。
- [量测与反例实验](campaign.md)给出 24,576 个种子上的分辨率、预算、误差界和复测比较。[版图实验](placement.md)固定六个搜索结果后在四种场中评估。
- `node validation/audit.mjs` 检查各批次的进度、总数、配对关系和记录中列出的源码摘要。新生成的数据和已提交结果可用构建脚本比对。摘要能识别文件变化，无法单独证明采集来源。

## 七小时长测

[逐分钟日志](../validation/seven-hours/progress.jsonl) · [结束记录](../validation/seven-hours/summary.json) · [验证程序](../validation/check.mjs)

2026 年 12 月 22 日北京时间 03:12:02.035 开始，10:12:07.040 结束。Node.js v24.22.0 进程以单调时钟计时 25,205.0004 秒，进程 CPU 时间 21,421.811 秒，峰值常驻内存 190 MiB。日志检查器通过 420 个分钟记录与结束摘要。下表只统计这一次连续运行，其他实验没有并入计时。

| 指标 | 结果 |
| --- | ---: |
| 批次 | 4,357,824 |
| 模拟阵列 | 69,725,184 |
| 码区间 | 57,074,322,456 |
| 其中不可达 | 14,649,584,360 |
| 中心判决复查 | 42,424,738,094 |
| 中心判决最大整数差 | 0 |
| DNL 总和绝对峰值 | 9.095 × 10⁻¹³ LSB |
| 原始 / 中心重建 RMS 复算最大差 | 9.095 × 10⁻¹³ / 4.547 × 10⁻¹³ LSB |
| 边界反算最大差 | 6.185 × 10⁻¹¹ LSB |

压力输入包含严重失配和建立不足，故意产生不可达码。这里的不可达码数是算法覆盖情况，不能用于估计正常工艺缺码比例。

每批生成 16 个 3–12 位阵列，改变电容失配、哑元、比较器失调和建立残留。主路径递归划分所有输入区间，并复查宽度超过 10⁻⁹ LSB 的码中心判决。相互独立的对照包括按电荷比较并做 45 次二分搜索的 8 个边界、两点高斯积分的原始和校正均方误差、DNL 全量程和。检查每个中点的整数输出必须完全相等。其余差异的绝对上限设为 10⁻⁸。

从头运行时给出新的目录，脚本会自动创建。计时采用单调时钟，其中每约 180 ms 计算后让出约 25 ms。结束记录同时包含墙钟时间和进程 CPU 时间。检查器核对开始与结束时间、源码摘要、计数关系、分钟间隔和误差峰值。摘要按 LF 归一化。检查日志无法代替实际复算。

```sh
node validation/endurance.mjs --seconds 25205 run-016
node validation/check.mjs run-016
node validation/endurance.mjs --batches 1 replay-016 12345
```

末行只复算编号 12345 的一批。长测覆盖静态求解与转换内核，FFT、回归、界面、RTL 和布局比较分别验证。

## 数字逻辑、浏览器和归档

- 在独立环境安装 `yowasp-yosys` 后运行 `python validation/formal.py` 与 `python validation/fixed.py`。安装 Icarus Verilog 后运行 `python validation/cosim.py`，再用 `node tools/trace.mjs` 重建时序图数据。详见[数字验证范围](rtl.md)。
- Windows 装有 Microsoft Edge 及 Python Playwright 时运行 `python validation/browser.py docs/index.html out`。脚本显式指定 Microsoft Edge 的可执行文件，使用临时隔离环境且断网，不读取个人浏览器配置。[浏览器记录](../validation/browser.json) 覆盖 14 个视图、5 个屏宽、4 个批次分栏、相干采样起相变化和 JSON 导出、工程文件、CSV 回放、键盘操作和错误输入。
- 用 Python 3.12 运行 `python tools/package.py out`。归档使用固定清单、固定时间和 SHA-256，文件已存在时拒绝覆盖。解压至新目录后可将上述浏览器命令的第一个参数指向 BitForge.html。
