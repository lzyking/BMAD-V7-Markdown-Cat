---
topic: Markdown Cat - 面向受控企业电脑的免安装便携双栏 Markdown 编辑器
goal: 打造无需管理员权限、双击即用、支持双栏拖拽分割线、实时所见即所得与自动存盘的跨平台 Markdown 编辑器（V1 先支持 MacBook Pro，后续覆盖 Win10/11）
mode: partner
created: 2026-12-13T07:43
status: complete
---

- (direction by user) 免安装双击直接运行，绕开公司 IT 扫描与管理员权限限制
- (direction by user) 目标平台为受控 Win10/Win11 与 MacBook Pro，V1 仅要求在 MacBook Pro 上运行
- (direction by user) 双栏布局（源码编辑 + 实时所见即所得预览），中间有可拖拽分割线
- (direction by user) 支持直接输入常见 Markdown 语法符号并实时渲染
- (direction by user) 支持自定义设置 Markdown 文件存储路径，具备自动存盘能力
- (technique) started First Principles Thinking
- (idea by coach) 第一性原理追问：把「免安装」剥离到本质，它甚至不一定需要传统安装包——可以是解压即用的绿色单文件可执行包（放桌面或U盘就能跑），也可以是单HTML文件直连本地目录
- (direction by user) 纯绿色单文件形态：无需安装向导、不写注册表、只有一个文件，双击直接运行
- (idea by coach) 绿色软件的「状态记忆」也保持极简：配置与自动存盘不依赖系统目录，首次选定存储路径后无感自动落盘，不弹确认框
- (idea by user) 按Mac/Win分别提供默认存储路径并支持自定义与持久化记忆，启动时检测路径是否存在，缺失则提示重设
- (technique) started SCAMPER Method
- (idea by coach) SCAMPER-消除与改造：砍掉繁杂菜单栏，只保留纯粹「左写右看」可拖拽双栏+左右同步滚动，聚焦极简体验
- (idea by user) 生成的文件格式为标准 .md
- (idea by user) 支持多款 Theme 配色切换，参考 Antigravity 视觉风格
- (idea by user) 保持简洁的顶部菜单栏
- (idea by user) 输入「/」触发 Markdown 常见语法快捷命令面板（如标题 #/##/###、分隔符、待办事项），选中即插入生效
- (idea by user) 支持图片插入
- (idea by user) 支持导出为 PDF 和 HTML 格式
- (idea by user) 软件底部状态栏实时显示字数
- (technique) started Ship in 60 Minutes
- (idea by coach) Ship in 60 Minutes 火花：图片插入（自动拷贝到同级 assets 目录保持绿色便携）与 PDF/HTML 导出（借力系统原生打印能力）可大幅缩短 V1 交付周期
- (decision by user) V1 极简版核心必选（MVP）：1.双栏目（含可拖拽分割线）2.输入区与预览区实时显示 3.存储路径自定义 4.自动存盘 5.手动输入 Markdown 语法实时生效；其余（/ 快捷命令、Theme、图片、PDF/HTML导出、字数统计）可作为增强项排期
- (decision by user) MoSCoW 最终边界确认：Must(V1 Mac极简版: 绿色单文件/双栏拖拽/常见MD语法实时渲染/路径自定义与缺失检测/自动存盘.md/简洁菜单栏)；Should(V1.5: /快捷命令/底部字数/同步滚动/Antigravity多Theme)；Could(V2: Win10-11/图片assets便携插入/PDF与HTML导出)；Won't(复杂文件树/云同步/插件市场/安装向导)
- (insight) 核心洞察：「单文件绿色免安装」+「分平台默认路径与缺失重设」+「标准.md自动存盘」共同构成了Markdown Cat的零痕迹便携哲学；V1先锚定MacBook Pro极简双栏所见即所得MVP，V1.5补齐/快捷命令与Antigravity多Theme，V2扩展Win10/11与便携图片/PDF-HTML导出
