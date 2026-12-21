# 数字控制与定点重建

[控制器](../rtl/sar_control.v) 对应一次保持期间的逐位判决。所有端口以时钟上升沿为准。默认 BITS 为 10，实验覆盖 3 至 14 位。

| 时刻 | 行为 |
| --- | --- |
| reset 高 | 同步清除 busy、valid、trial 和 code |
| 空闲并接受 start | busy 拉高，trial 只置最高位 |
| 忙时每个上升沿 | 外部模拟 DAC 已建立，输入大于等于阈值时 compare 为 1。接受或清除当前位，并置下一试探位。忙时忽略 start |
| 最低位判决完成 | code 和最终 trial 一致，valid 高一拍，busy 清零。下个沿可接受新请求 |

控制器不产生模拟时钟，也不处理异步比较器亚稳态。输入采样保持、比较器同步、转换周期和时序约束需由硬件设计另行实现。若 start 持续为高，回到空闲就会再次接受。

## 重建数据

网页「数字校准 → ROM」或下列命令生成 `centers.mem`。默认使用 2,048 对模拟参考输入。传入额外配对文件时，使用该文件的前半段训练并以后半段检查覆盖。

```sh
node cli.mjs rom examples/gradient.json > centers.mem
node cli.mjs rom examples/gradient.json examples/pairs.csv > centers-external.mem
```

每行是一个无符号十六进制数，按数字码升序。计算 round(64 × 浮点重建值)，半整数向正无穷取整，饱和到 [0, 2^(BITS+6)−1]。未饱和的误差不超过 1/128 LSB。将导出的文件以 `centers.mem` 放在综合或仿真工作目录，保持源工程位数与 [reconstruct.v](../rtl/reconstruct.v) 的 BITS 一致。控制器 code 接 ROM code，valid 接 valid。输入有效的时钟沿后输出 ready 有效，数值为 value / 64 LSB。ready 为低时忽略 value。目标器件需支持存储初始化或实现等效的装载流程。

## 验证范围

运行 `python validation/formal.py`。脚本要求 PATH 上有 yowasp-yosys，使用 Yosys 0.72 生成了[记录](../validation/formal.json)。

[独立规格](../rtl/check.v) 以剩余位数计数和移位拼字描述预期行为。所有寄存器从 0 开始。对每个 N，允许 reset、start、compare 在各步自由取值，检查 2N+4 步内忙闲、完成脉冲、输出保持和忙时试探字相符。最长 32 步。这是有界时序检查，未证明无界行为，也没有建立模拟器件模型。

脚本还对默认控制器执行通用逻辑综合并检查网表，另从 10 位重建模块的存储器初始化参数读回 1,024 个 16 位字，与导出结果逐字比较。没有对特定 FPGA 或 ASIC 做布局布线、时序收敛或功耗估计。
