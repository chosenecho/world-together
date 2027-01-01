# 一起看世界文档

[需求](PRD.md) · [架构](architecture.md) · [界面](ui-design.md) · [数据来源](sources.md) · [测试](testing.md) · [覆盖](coverage.md) · [版本](../CHANGELOG.md)

工具 world_view 的 open 只请求打开当前会话右栏。授权后 read 返回 view。point、guide、stop、home、fold、end 必须带上最近回执的 view。point 另传 id，例如 prairie、skunk、redwood、P015 或 P109，可传 side 为 A 或 B。guide 从焦点图当前选点沿有依据的河段前进。手动接手后先重新读取，用户要求继续时才重新带路。
