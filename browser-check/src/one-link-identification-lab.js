import {
  ONE_LINK_TRUTH,
  fitOneLinkParameters,
  makeOneLinkData,
  predictOneLinkTorque,
  rootMeanSquareError,
} from './one-link-identification-math.js';

const PARAMETER_LABELS = [
  ['θᵢ', '惯性组合', 'kg·m²'],
  ['θg', '重力组合', 'N·m'],
  ['fv', '黏性摩擦', 'N·m·s/rad'],
  ['fc', '库仑摩擦', 'N·m'],
  ['fb', '力矩偏置', 'N·m'],
];

function svgChart(rows, measuredKey, predictedKey, title) {
  const width = 640;
  const height = 250;
  const left = 48;
  const right = 14;
  const top = 18;
  const bottom = 35;
  const values = rows.flatMap((row) => [row[measuredKey], row[predictedKey]]);
  let minimum = Math.min(...values);
  let maximum = Math.max(...values);
  const padding = Math.max((maximum - minimum) * 0.12, 0.03);
  minimum -= padding;
  maximum += padding;
  const x = (index) => left + (width - left - right) * index / Math.max(rows.length - 1, 1);
  const y = (value) => top + (height - top - bottom) * (maximum - value) / (maximum - minimum || 1);
  const polyline = (key) => rows.map((row, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(row[key]).toFixed(1)}`).join(' ');
  const tickValues = [minimum, (minimum + maximum) / 2, maximum];
  const grid = tickValues.map((value) => `<g><line x1="${left}" y1="${y(value).toFixed(1)}" x2="${width - right}" y2="${y(value).toFixed(1)}"/><text x="${left - 8}" y="${(y(value) + 3).toFixed(1)}">${value.toFixed(2)}</text></g>`).join('');
  const lastTime = rows.at(-1)?.t ?? 0;
  return `<svg class="id-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${title}">
    <title>${title}</title><text class="chart-axis-title" x="${left}" y="11">τ (N·m)</text>
    ${grid}<path class="chart-truth" d="${polyline(measuredKey)}"/><path class="chart-estimate" d="${polyline(predictedKey)}"/>
    <text class="chart-time" x="${left}" y="${height - 10}">0 s</text><text class="chart-time" x="${width - right}" y="${height - 10}" text-anchor="end">${lastTime.toFixed(1)} s</text>
  </svg>`;
}

function formatNumber(value, digits = 4) {
  if (!Number.isFinite(value)) return '∞';
  return value.toFixed(digits);
}

export function mountOneLinkIdentificationLab(root) {
  if (!root) return;
  root.innerHTML = `
    <section class="id-lab" aria-labelledby="id-lab-title">
      <div class="id-lab-header"><div><p class="eyebrow">INTERACTIVE EXPERIMENT · 01</p><h3 id="id-lab-title">从合成力矩恢复回归参数</h3><p>真值固定，训练集加噪声。切换激励后观察估计误差与矩阵条件性。</p></div><span class="id-lab-status" role="status">可重复实验</span></div>
      <div class="id-lab-controls">
        <label class="id-control"><span>激励轨迹</span><select data-control="trajectory"><option value="rich">宽角度、多频基线</option><option value="limited">窄角度、低速</option></select></label>
        <label class="id-control"><span>力矩噪声标准差 <output data-output="noise">0.03</output> N·m</span><input data-control="noise" type="range" min="0" max="0.20" step="0.01" value="0.03" /></label>
        <label class="id-control"><span>采样数 <output data-output="samples">240</output></span><input data-control="samples" type="range" min="60" max="500" step="20" value="240" /></label>
        <button class="id-reset" type="button" data-control="reset">恢复默认</button>
      </div>
      <div class="id-metrics" aria-live="polite">
        <div><span>实用秩</span><strong data-metric="rank">—</strong><small>相对奇异值阈值 10⁻⁴</small></div>
        <div><span>列归一化条件数</span><strong data-metric="condition">—</strong><small>按回归列二范数缩放</small></div>
        <div><span>训练力矩 RMSE</span><strong data-metric="train">—</strong><small>N·m，含测量噪声</small></div>
        <div><span>独立轨迹 RMSE</span><strong data-metric="validation">—</strong><small>N·m，对照无噪声真值</small></div>
      </div>
      <div class="id-charts">
        <figure><figcaption><strong>训练集</strong><span>带噪测量与估计模型</span></figcaption><div data-chart="train"></div><div class="id-legend"><span><i class="legend-measured"></i>带噪测量</span><span><i class="legend-estimated"></i>估计模型</span></div></figure>
        <figure><figcaption><strong>独立验证轨迹</strong><span>真值模型与估计模型</span></figcaption><div data-chart="validation"></div><div class="id-legend"><span><i class="legend-measured"></i>真值力矩</span><span><i class="legend-estimated"></i>估计模型</span></div></figure>
      </div>
      <div class="id-parameter-wrap"><h4>回归系数对照</h4><div class="id-table-scroll"><table class="id-parameter-table"><thead><tr><th>参数</th><th>含义</th><th>真值</th><th>估计</th><th>估计误差</th></tr></thead><tbody data-parameters></tbody></table></div></div>
      <p class="id-lab-note" data-note>实验使用解析生成的 q、q̇、q̈，避免数值微分误差。随机噪声固定种子，参数调整后结果可复现。该仿真验证回归与估计流程，不代表真实 FR3 的摩擦数据。</p>
    </section>`;

  const trajectoryControl = root.querySelector('[data-control="trajectory"]');
  const noiseControl = root.querySelector('[data-control="noise"]');
  const sampleControl = root.querySelector('[data-control="samples"]');
  const update = () => {
    const noiseNm = Number(noiseControl.value);
    const sampleCount = Number(sampleControl.value);
    root.querySelector('[data-output="noise"]').value = noiseNm.toFixed(2);
    root.querySelector('[data-output="noise"]').textContent = noiseNm.toFixed(2);
    root.querySelector('[data-output="samples"]').value = String(sampleCount);
    root.querySelector('[data-output="samples"]').textContent = String(sampleCount);

    const training = makeOneLinkData({ kind: trajectoryControl.value, sampleCount, noiseNm, seed: 20261223 });
    const fit = fitOneLinkParameters(training);
    const trainingComparison = training.map((row) => ({
      ...row,
      measured: row.measuredTorque,
      predicted: predictOneLinkTorque(row, fit.parameters),
    }));
    const validation = makeOneLinkData({ kind: 'rich', variant: 1, sampleCount: 320, noiseNm: 0, seed: 53, duration: 12 });
    const validationComparison = validation.map((row) => ({
      ...row,
      truth: row.torque,
      predicted: predictOneLinkTorque(row, fit.parameters),
    }));
    const trainingRmse = rootMeanSquareError(trainingComparison.map((row) => row.measured - row.predicted));
    const validationRmse = rootMeanSquareError(validationComparison.map((row) => row.truth - row.predicted));

    root.querySelector('[data-metric="rank"]').textContent = `${fit.practicalRank} / 5`;
    root.querySelector('[data-metric="condition"]').textContent = formatNumber(fit.condition, 1);
    root.querySelector('[data-metric="train"]').textContent = `${formatNumber(trainingRmse, 4)} N·m`;
    root.querySelector('[data-metric="validation"]').textContent = `${formatNumber(validationRmse, 4)} N·m`;
    root.querySelector('[data-chart="train"]').innerHTML = svgChart(trainingComparison, 'measured', 'predicted', '训练集带噪测量力矩与估计模型');
    root.querySelector('[data-chart="validation"]').innerHTML = svgChart(validationComparison, 'truth', 'predicted', '独立验证轨迹的真值力矩与估计模型');
    root.querySelector('[data-parameters]').innerHTML = PARAMETER_LABELS.map(([symbol, label, unit], index) => {
      const truth = ONE_LINK_TRUTH[index];
      const estimate = fit.parameters[index];
      const error = estimate - truth;
      return `<tr><th scope="row">${symbol}<small>${unit}</small></th><td>${label}</td><td>${truth.toFixed(4)}</td><td>${estimate.toFixed(4)}</td><td>${error >= 0 ? '+' : ''}${error.toFixed(4)}</td></tr>`;
    }).join('');

    const note = root.querySelector('[data-note]');
    note.classList.toggle('id-warning', fit.practicalRank < 5 || fit.condition > 1e3);
    note.textContent = fit.practicalRank < 5 || fit.condition > 1e3
      ? `当前回归矩阵实用秩为 ${fit.practicalRank}/5，条件数为 ${formatNumber(fit.condition, 1)}。条件数超过 10³ 时显示提示，属于本实验的教学警戒线，并非通用标准。参数分解对噪声敏感。训练误差较小也不能证明每个系数可靠，建议切换到宽角度、多频激励并比较独立轨迹误差。`
      : '实验使用解析生成的 q、q̇、q̈，避免数值微分误差。随机噪声固定种子，参数调整后结果可复现。该仿真验证回归与估计流程，不代表真实 FR3 的摩擦数据。';
  };

  trajectoryControl.addEventListener('change', update);
  noiseControl.addEventListener('input', update);
  sampleControl.addEventListener('input', update);
  root.querySelector('[data-control="reset"]').addEventListener('click', () => {
    trajectoryControl.value = 'rich';
    noiseControl.value = '0.03';
    sampleControl.value = '240';
    update();
  });
  update();
}
