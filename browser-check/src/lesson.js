import MarkdownIt from 'markdown-it';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import './style.css';
import './lesson.css';
import oneLinkSource from '../../chapters/parameter-identification/01-one-link-inverse-dynamics-regression.mdx?raw';
import identifiabilitySource from '../../chapters/parameter-identification/02-identifiability-and-physical-consistency.mdx?raw';
import { mountOneLinkIdentificationLab } from './one-link-identification-lab.js';

const markdown = new MarkdownIt({ html: false, linkify: true, typographer: true });

const lessonId = document.body.dataset.lesson;
const lessonSource = lessonId === 'identifiability' ? identifiabilitySource : oneLinkSource;
const sourceWithoutFrontmatter = lessonSource.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
const mathExpressions = [];
const sourceWithMathPlaceholders = sourceWithoutFrontmatter
  .replace(/\\\[([\s\S]*?)\\\]/g, (_, expression) => {
    const index = mathExpressions.push({ expression: expression.trim(), displayMode: true }) - 1;
    return `MATHDISPLAYTOKEN${index}END`;
  })
  .replace(/\\\(([\s\S]*?)\\\)/g, (_, expression) => {
    const index = mathExpressions.push({ expression, displayMode: false }) - 1;
    return `MATHINLINETOKEN${index}END`;
  });

const article = document.querySelector('#lesson-content');
let renderedArticle = markdown.render(sourceWithMathPlaceholders);
mathExpressions.forEach(({ expression, displayMode }, index) => {
  const token = `${displayMode ? 'MATHDISPLAYTOKEN' : 'MATHINLINETOKEN'}${index}END`;
  const renderedMath = katex.renderToString(expression, {
    displayMode,
    throwOnError: false,
    errorColor: '#a33d2d',
    output: 'htmlAndMathml',
  });
  const replacement = displayMode ? `<div class="katex-display">${renderedMath}</div>` : renderedMath;
  renderedArticle = renderedArticle.replace(`<p>${token}</p>`, replacement).replace(token, replacement);
});
if (lessonId === 'one-link') {
  renderedArticle = renderedArticle.replace('<p>ONE_LINK_IDENTIFICATION_LAB</p>', '<div data-one-link-identification-lab></div>');
}
article.innerHTML = renderedArticle;
if (lessonId === 'one-link') mountOneLinkIdentificationLab(article.querySelector('[data-one-link-identification-lab]'));

const headings = [...article.querySelectorAll('h2')];
const toc = document.querySelector('#lesson-toc');
for (const [index, heading] of headings.entries()) {
  const id = `section-${String(index + 1).padStart(2, '0')}`;
  heading.id = id;
  const link = document.createElement('a');
  link.href = `#${id}`;
  link.textContent = heading.textContent.replace(/^\d+\.\s*/, '');
  link.dataset.index = String(index + 1).padStart(2, '0');
  toc.append(link);
}

const title = article.querySelector('h1');
if (title) document.title = `${title.textContent} · sys0 is all you need`;
if (lessonId === 'identifiability') {
  document.querySelector('.lesson-next').innerHTML = '<a href="./parameter-identification.html"><span>上一节</span><strong>单连杆逆动力学回归 · 01 ↗</strong></a><div><span>后续</span><strong>FR3 合成数据与激励实验</strong></div>';
} else {
  document.querySelector('.lesson-next div strong').innerHTML = '<a href="./identifiability.html">可辨识性与物理一致性 · 02 ↗</a>';
}
