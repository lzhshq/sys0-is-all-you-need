import './style.css';

const demoDetails = {
  model: {
    index: 'DEMO 01 / 05', title: '七轴关节操控', description: '拖动七个关节目标，观察 FR3 姿态变化。',
    visualTitle: '七轴关节操控', mediaState: 'GIF 待录制', mediaDescription: '当前已有可交互仿真，演示片段将在录制和检查后加入。',
    status: '交互仿真可用', tag: '交互可用', action: '打开交互仿真', href: '#unit-01', ready: true,
  },
  ik: {
    index: 'DEMO 02 / 05', title: '多种 IK 求解对照', description: '伪逆、DLS 与零空间方法将在相同目标和约束下比较。',
    visualTitle: '多种 IK 求解对照', mediaState: '实验与 GIF 待完成', mediaDescription: '算法实现、统一测试场景和验证结果完成后再加入演示片段。',
    status: '实验规划中', tag: '规划中', action: '查看学习地图', href: '#roadmap', ready: false,
  },
  rnea: {
    index: 'DEMO 03 / 05', title: 'RNEA 力矩递推', description: '展示递推变量，并将独立实现与 MuJoCo 结果对照。',
    visualTitle: 'RNEA 力矩递推', mediaState: '实验与 GIF 待完成', mediaDescription: '先完成推导、实现和数值对照，再录制动画。',
    status: '实验规划中', tag: '规划中', action: '查看学习地图', href: '#roadmap', ready: false,
  },
  identify: {
    index: 'DEMO 04 / 05', title: '单连杆参数辨识', description: '调整数据激励和测量噪声，查看回归系数、矩阵条件性与独立轨迹误差。',
    visualTitle: '单连杆参数辨识', mediaState: '交互章节可用 · GIF 待录制', mediaDescription: '已加入可重复的合成数据与最小二乘实验，演示片段将在录制和检查后加入。',
    status: '单连杆实验可用', tag: '交互实验', action: '打开参数辨识实验', href: './parameter-identification.html', ready: false,
  },
  compliance: {
    index: 'DEMO 05 / 05', title: '柔顺接触控制', description: '后续比较阻抗和导纳控制下的位移、接触力与响应。',
    visualTitle: '柔顺接触控制', mediaState: '实验与 GIF 待完成', mediaDescription: '接触场景和控制验证通过后再录制对应片段。',
    status: '实验规划中', tag: '规划中', action: '查看学习地图', href: '#roadmap', ready: false,
  },
};

const options = [...document.querySelectorAll('.demo-option')];
for (const option of options) {
  option.addEventListener('click', () => {
    const details = demoDetails[option.dataset.demo];
    if (!details) return;
    for (const item of options) {
      const selected = item === option;
      item.classList.toggle('selected', selected);
      item.setAttribute('aria-selected', String(selected));
      item.tabIndex = selected ? 0 : -1;
    }
    document.querySelector('#demo-index').textContent = details.index;
    document.querySelector('#demo-title').textContent = details.title;
    document.querySelector('#demo-description').textContent = details.description;
    document.querySelector('#demo-visual-title').textContent = details.visualTitle;
    document.querySelector('#media-state').textContent = details.mediaState;
    document.querySelector('#media-description').textContent = details.mediaDescription;
    document.querySelector('#demo-status').textContent = details.status;
    document.querySelector('#demo-tag').textContent = details.tag;
    const media = document.querySelector('#demo-media');
    media.dataset.demo = option.dataset.demo;
    media.classList.toggle('demo-ready', details.ready);
    const action = document.querySelector('#demo-action');
    action.href = details.href;
    action.innerHTML = `${details.action} <span aria-hidden="true">↗</span>`;
  });
}
