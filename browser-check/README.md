# FR3 浏览器仿真验证

这是项目第一阶段的最小技术验证。MuJoCo 官方 JavaScript/WASM 包在浏览器中执行仿真，MuJoCo `mjvScene` 提供更新后的场景几何，Three.js 通过 WebGL 绘制 FR3 模型并提供轨道相机交互。

## 运行

```bash
npm run dev
```

页面提供七个关节滑块、暂停／继续、单步和复位控制。拖动视口可以旋转相机，滚轮可以缩放。

## 渲染路径

`public/fr3-browser.xml` 与 `public/assets/` 中的 OBJ/STL 文件来自 MuJoCo Menagerie 的 FR3 模型。MuJoCo WASM 载入完整 MJCF、网格、动力学参数与执行器。每帧调用 `mjv_updateScene`，读取 MuJoCo 生成的网格实例位姿，再交给 Three.js 的 WebGLRenderer。网格顶点按模型缓存，运行时只更新实例变换矩阵。

此页面不提供逐三角形 Canvas 软件回退。若 WebGL context 创建失败，页面会直接说明原因和排查方向。网页脚本不能绕过浏览器策略、操作系统图形服务或 GPU 驱动限制。

## 验证范围

- MuJoCo WASM 模型维度应为 `nq=7`、`nv=7`、`nu=7`、`njnt=7`。
- FR3 完整视觉网格从 MuJoCo 场景加载，模型运动跟随 MuJoCo 的场景几何位姿。
- 关节滑块更新位置执行器目标，支持暂停、单步和复位。
- `npm run build` 验证打包。

## WebGL 故障定位

1. 在普通桌面浏览器的开发者控制台运行 `document.createElement('canvas').getContext('webgl2')`。若结果是 `null`，故障发生在 WebGL 初始化层，尚未进入 FR3 模型代码。
2. 检查浏览器的硬件加速设置、GPU/驱动状态和远程桌面环境，然后完全重启浏览器并复测。
3. 若只在 Codex 内嵌浏览器中失败、同机普通浏览器成功，说明限制位于内嵌浏览器运行环境。应用代码无法启用该环境禁用的 WebGL。
4. 若能创建 context 但页面仍失败，再查看控制台中的模型、资源请求或 Three.js 错误。

当前测试环境曾观测到 `webgl2`、`webgl` 和 `experimental-webgl` 的 `getContext()` 都返回 `null`。这个现象说明该嵌入式浏览器当时无法给页面提供 context，不能单凭它推断本机所有浏览器或 GPU 都不可用。

模型来源为 [MuJoCo Menagerie FR3](https://github.com/google-deepmind/mujoco_menagerie/tree/main/franka_fr3)，对应 Apache License 2.0 文本见 `MODEL-LICENSE.txt`。MuJoCo WASM 来自 [MuJoCo 官方仓库](https://github.com/google-deepmind/mujoco/tree/main/wasm)。
