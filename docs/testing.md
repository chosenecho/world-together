# 验证

Node 24 与 npm，无需安装依赖。运行 `npm run regression`，对照 tests/regression/baseline.json 的文件与测试名，失败、跳过、缺项和多项均失败。报告写入 `.regression/report.json`。L0 检查入口、图标、词典、可复现构建和 npm 包。L1 验证路径、故障与手势。L2 使用模拟宿主检查真实模块的会话和回执。

可选实机验证在空会话中调用 open，确认默认拒读。授权后 read、point、guide，中途拖动 B，再试旧回执。收起后重开、切换会话、结束。分别核对八语、明暗主题和 300 像素栏。记录宿主平台、版本、模型参与情况和实际结果。
## 重建客户端

仅修改客户端源码时需要重建。使用 esbuild 0.25.12 和 DSH 0.4.0-rc.2 提供的 @deepseek-ai/dsh-typert-protocol、zod 4.6.6。运行 `npm install --prefix .scratch --no-save esbuild@0.25.12`，然后运行 `node build.mjs <DSH的node_modules目录>`。核对 bundle.js 和 tests/regression/bundle.json 的变更。日常回归直接比较源码与成品摘要，执行编译后的客户端，不重新下载依赖。随包库的许可见[第三方声明](third-party.md)。

## W02 浏览器验证

构建后运行 `node tests/panel.browser.mjs <playwright-core 绝对目录> <Chrome 可执行文件路径>`。使用独立临时配置和本地拦截的测试页，连接本仓通道。按住、移动、松手及失捕用浏览器指针，取消事件由测试派发。宿主接口、会话及工具调用由测试驱动，无需启动 DSH。用测试桥延迟 permission、answer 或确认返回，分别检查面板可见性、共享勾选、通道拒读和新手势。结束超时用真实通道计时器。
