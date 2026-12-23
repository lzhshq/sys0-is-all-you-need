export const ONE_LINK_TRUTH = [0.12, 1.8, 0.08, 0.12, 0.03];
const TWO_PI = 2 * Math.PI;

function trajectoryAt(t, kind, variant) {
  if (kind === 'limited') {
    const w = TWO_PI * 0.22;
    return {
      q: 0.42 + 0.055 * Math.sin(w * t),
      qd: 0.055 * w * Math.cos(w * t),
      qdd: -0.055 * w * w * Math.sin(w * t),
    };
  }

  const terms = variant === 1
    ? [[0.5, 0.39, -0.3], [0.31, 0.79, 1.1], [0.17, 1.21, 0.25]]
    : [[0.58, 0.31, 0.1], [0.34, 0.67, 0.8], [0.2, 1.09, -0.45]];
  return terms.reduce((state, [amplitude, frequency, phase]) => {
    const w = TWO_PI * frequency;
    const angle = w * t + phase;
    state.q += amplitude * Math.sin(angle);
    state.qd += amplitude * w * Math.cos(angle);
    state.qdd -= amplitude * w * w * Math.sin(angle);
    return state;
  }, { q: 0.18, qd: 0, qdd: 0 });
}

export function makeOneLinkData({ kind = 'rich', variant = 0, sampleCount = 240, noiseNm = 0, seed = 20261223, truth = ONE_LINK_TRUTH, duration = 12 } = {}) {
  let randomState = seed >>> 0;
  const random = () => {
    randomState = (1664525 * randomState + 1013904223) >>> 0;
    return randomState / 4294967296;
  };
  let spareNormal = null;
  const normal = () => {
    if (spareNormal !== null) {
      const value = spareNormal;
      spareNormal = null;
      return value;
    }
    const u1 = Math.max(random(), 1e-12);
    const u2 = random();
    const radius = Math.sqrt(-2 * Math.log(u1));
    const angle = TWO_PI * u2;
    spareNormal = radius * Math.sin(angle);
    return radius * Math.cos(angle);
  };

  const rows = [];
  for (let index = 0; index < sampleCount; index += 1) {
    const t = duration * index / Math.max(sampleCount - 1, 1);
    const state = trajectoryAt(t, kind, variant);
    const row = [state.qdd, Math.cos(state.q), state.qd, Math.sign(state.qd), 1];
    const torque = row.reduce((sum, value, column) => sum + value * truth[column], 0);
    rows.push({ t, ...state, row, torque, measuredTorque: torque + noiseNm * normal() });
  }
  return rows;
}

function columnScales(rows) {
  return Array.from({ length: 5 }, (_, column) => {
    const norm = Math.sqrt(rows.reduce((sum, row) => sum + row.row[column] ** 2, 0));
    return norm || 1;
  });
}

function solveHouseholderLeastSquares(matrix, target) {
  const rowCount = matrix.length;
  const columnCount = matrix[0].length;
  const a = matrix.map((row) => row.slice());
  const b = target.slice();

  for (let column = 0; column < columnCount; column += 1) {
    let norm = 0;
    for (let row = column; row < rowCount; row += 1) norm = Math.hypot(norm, a[row][column]);
    if (norm < 1e-14) continue;
    const alpha = a[column][column] >= 0 ? -norm : norm;
    const vector = Array.from({ length: rowCount - column }, (_, index) => a[column + index][column]);
    vector[0] -= alpha;
    const denominator = vector.reduce((sum, value) => sum + value * value, 0);
    if (denominator < 1e-28) continue;
    const beta = 2 / denominator;

    for (let targetColumn = column; targetColumn < columnCount; targetColumn += 1) {
      let projection = 0;
      for (let row = column; row < rowCount; row += 1) projection += vector[row - column] * a[row][targetColumn];
      projection *= beta;
      for (let row = column; row < rowCount; row += 1) a[row][targetColumn] -= projection * vector[row - column];
    }
    let projection = 0;
    for (let row = column; row < rowCount; row += 1) projection += vector[row - column] * b[row];
    projection *= beta;
    for (let row = column; row < rowCount; row += 1) b[row] -= projection * vector[row - column];
  }

  const solution = Array(columnCount).fill(0);
  for (let row = columnCount - 1; row >= 0; row -= 1) {
    let value = b[row];
    for (let column = row + 1; column < columnCount; column += 1) value -= a[row][column] * solution[column];
    solution[row] = Math.abs(a[row][row]) < 1e-14 ? 0 : value / a[row][row];
  }
  return solution;
}

function symmetricEigenvalues(matrix) {
  const size = matrix.length;
  const a = matrix.map((row) => row.slice());
  for (let iteration = 0; iteration < 120; iteration += 1) {
    let p = 0;
    let q = 1;
    let largest = 0;
    for (let row = 0; row < size; row += 1) {
      for (let column = row + 1; column < size; column += 1) {
        if (Math.abs(a[row][column]) > largest) {
          largest = Math.abs(a[row][column]);
          p = row;
          q = column;
        }
      }
    }
    if (largest < 1e-13) break;
    const angle = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]);
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    const app = cosine ** 2 * a[p][p] - 2 * sine * cosine * a[p][q] + sine ** 2 * a[q][q];
    const aqq = sine ** 2 * a[p][p] + 2 * sine * cosine * a[p][q] + cosine ** 2 * a[q][q];
    for (let index = 0; index < size; index += 1) {
      if (index === p || index === q) continue;
      const aip = cosine * a[index][p] - sine * a[index][q];
      const aiq = sine * a[index][p] + cosine * a[index][q];
      a[index][p] = a[p][index] = aip;
      a[index][q] = a[q][index] = aiq;
    }
    a[p][p] = app;
    a[q][q] = aqq;
    a[p][q] = a[q][p] = 0;
  }
  return a.map((row, index) => row[index]).map((value) => Math.sqrt(Math.max(value, 0))).sort((a, b) => b - a);
}

export function fitOneLinkParameters(rows) {
  const scales = columnScales(rows);
  const scaledMatrix = rows.map((row) => row.row.map((value, column) => value / scales[column]));
  const scaledParameters = solveHouseholderLeastSquares(scaledMatrix, rows.map((row) => row.measuredTorque));
  const parameters = scaledParameters.map((value, column) => value / scales[column]);
  const gram = Array.from({ length: 5 }, (_, i) => Array.from({ length: 5 }, (_, j) => (
    scaledMatrix.reduce((sum, row) => sum + row[i] * row[j], 0)
  )));
  const singularValues = symmetricEigenvalues(gram);
  const relativeSingularValues = singularValues.map((value) => value / (singularValues[0] || 1));
  const practicalRank = relativeSingularValues.filter((value) => value > 1e-4).length;
  const condition = singularValues[4] > 0 ? singularValues[0] / singularValues[4] : Infinity;
  return { parameters, singularValues, relativeSingularValues, practicalRank, condition };
}

export function predictOneLinkTorque(row, parameters) {
  return row.row.reduce((sum, value, column) => sum + value * parameters[column], 0);
}

export function rootMeanSquareError(values) {
  return Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / Math.max(values.length, 1));
}
