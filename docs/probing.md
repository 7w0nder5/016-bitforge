# 从输出码给出可复查的线性区间

[两次补测](https://7w0nder5.github.io/016-bitforge/#recover) · [仍无法判定](https://7w0nder5.github.io/016-bitforge/#ambiguous) · [低报误差的反例](https://7w0nder5.github.io/016-bitforge/#bias)

目标是判定固定档位下所有码的绝对 DNL 和 INL 峰值是否都不超过限值 T。选择档位时只读取设定电压与输出整数码。必须保持转移特性单调、稳定，输入误差每一次都在 ±ε 内，包括参考源标定、漂移和设定误差。ε 是硬上限，不能用 RMS 或标准差替代。随机比较噪声、迟滞或切换档位会破坏前提。

## 先做一次闭环演练

```sh
node cli.mjs probe-csv examples/recover.json > coarse.csv
node cli.mjs probe examples/recover.json coarse.csv
node cli.mjs plan-csv examples/recover.json coarse.csv > plan.csv
node cli.mjs merge-csv examples/recover.json coarse.csv examples/answers.csv > combined.csv
node cli.mjs probe examples/recover.json combined.csv
node cli.mjs bounds-csv examples/recover.json combined.csv > bounds.csv
node cli.mjs envelope-csv examples/recover.json combined.csv > fit.csv
```

本例为 10 位、2.048 V。选定的最高两位修调为 −1.5、0 Cᵤ。`coarse.csv` 是选定档位后独立取得的 14,322 条仿真记录。初始评分区间为 [0.59375, 0.78125] LSB，横跨 0.75 LSB。两条新增设定输入为 703.40625 和 703.71875 LSB，约合 1.4068125 和 1.4074375 V。两次均返回码 703，合并后上界降为 0.71875 LSB。全量细扫另需 17,391 次。`ambiguous` 工程追加 16 次后区间仍为 [0.6875, 0.765625] LSB，应保留无法判定的结论。

- 实际采集时，用自己的工程和单一档位记录替换示例。计划有 `inputLsb,inputV,edgeCount` 三列，最后一列为该电压要约束的边界数。应答文件只含 `code,inputLsb`，每个设定点恰好一行，保留原始设定值，顺序不限。网页也能下载计划并追加读数。
- 每轮用合并记录替换上一轮，再生成计划。只有表头意味着结论明确或在现有分辨率下没有保证能收窄区间的中点。不能通过调小 ε 来代替标定。
- CSV 本身无法证明器件身份、已锁定的档位或记录独立性。工程中原有的修调量不会自动绑定外部采集。请另存设备编号、档位、激励源校准与采集时间。导出工程 JSON 不包含记录。外部 `probe` 输出标为 `external-replay`，`acquisitionVerified` 为 false。

## 上界与下界

令 M = 2ᴺ，转换边界 E₀ = 0，Eᴍ = M。使用理想 LSB，码 k 的区间宽度为 Eₖ₊₁ − Eₖ。记录 (k, v) 说明 Eₖ ≤ v + ε，Eₖ₊₁ ≥ v − ε，端点饱和按满量程截断。传播已有下界前缀最大值和上界后缀最小值，得到 Lₖ ≤ Eₖ ≤ Uₖ。导入时额外检查不同输出码的严格先后关系，例如零误差下同一设定电压不能对应两个码。

```text
INL[k] ∈ [L[k] - k, U[k] - k]
width[k] ∈ [max(0, L[k+1] - U[k]), U[k+1] - L[k]]
DNL[k] = width[k] - 1
S = max over all codes of abs(INL[k]) and abs(DNL[k])
```

对每个区间取距零最近和最远的距离，分别在全码域取最大值，得到 S 的下界和上界。上界 ≤ T 判通过，下界 > T 判未通过，其余保留无法判定。可能为零的宽度不等于已经证明缺码。内部使用双精度浮点，判定使用未格式化数值。仪器输入应为量化与舍入留出裕量。

[联合拟合](../src/feasible.mjs)令 rₖ = Eₖ − k。在评分限值 t 下，逐码将 [Lₖ−k, Uₖ−k] 与 [−t,t] 及上一步可行残差区间向下扩展 min(1,t)、向上扩展 t 后的区间求交。从 rᴍ = 0 向前回溯，取得同时满足各约束的一条曲线。对评分先尝试下界，必要时二分。该曲线满足放宽到闭区间的不等式，不能替代实际边界。独立 [SciPy 线性规划](../validation/intervals.py) 用原始记录逐条重建约束。

## 选择档位和补测

1. 在最高两位各枚举 −2 至 +2 Cᵤ、步进 0.5 Cᵤ 的 9 档，跳过无效电容。对每个有效组合，在主要进位点及相邻位置测边界，求评分下界。按下界、修调绝对值之和、档位索引排序。
2. 在预算内逐档完整扫描，单次耗费 (M−1)(N+F) 次转换，F 表示附加位。已知下界不小于当前最佳上界时可排除该档。因预算不足而未测的档位另记。取完整扫描中上界最小的档位。精确的「电容修调」视图则优先最少缺码，两处目标不同。
3. 锁档，另取一轮记录作判定。模拟器事后才计算真实评分和全网格最优评分。两者差不超过选中档评分上界减去所有档位下界的最小值。`probe` 报告包含筛查、完整扫描和独立验收的总读数，`probe-csv` 只导出独立验收数据。
4. 只对无法判定的样本补测。标记仍会导致上界超限的 INL 边界及 DNL 两端，取最接近中点的 max(F,7) 位附加网格点。若 ±ε 已触及原区间一端则跳过。仿真最多八轮，外部批量计划把同电压的请求合并。对照组另作整轮高精度复扫，各自与原约束合并。比较读数时不包含仪器换挡和建立时间。

## 检验前提

运行 `node cli.mjs bias` 或 `node cli.mjs bias-csv > biased.csv`。种子 2616105 的镜像阵列，锁档 −2、−0.5 Cᵤ，真实 S 为 0.78374239 LSB。施加 +1/8 LSB 固定偏置，却声明 ε = 1/64 LSB，补测后得到 [0.703125, 0.75]，误判通过。将**同一份** 14,331 行记录按 ε = 1/8 重算得到 [0.59375, 0.9375]，只能判为无法确定。增加读数不能修复错误的测量前提。批量压力实验另按各自声明值独立制订计划，见[批次报告](campaign.md)。
