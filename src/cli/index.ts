/**
 * CLI 交互工具
 * 使用 commander.js 实现命令行接口
 */

import { Command } from 'commander';
import { MonteCarloSimulator } from '../simulator/MonteCarloSimulator.js';
import { ImpactScorer } from '../scoring/ImpactScorer.js';
import { HtmlReporter } from '../reporters/HtmlReporter.js';
import { DataLoader } from '../loaders/DataLoader.js';
import { SyntheticDataGenerator, defaultHospitalData } from '../data/SyntheticDataGenerator.js';
import type { SimulationConfig, SimulationResult, QCCauseEvent } from '../types/index.js';
import { CausalGraph } from '../models/CausalGraph.js';
import * as fs from 'fs';
import * as path from 'path';

// 获取默认数据和事件列表
const { graph: defaultGraph, events: defaultEvents } = defaultHospitalData;

/**
 * 列出所有可用事件
 */
function listEvents(): void {
  console.log('\n可用质控事件列表：\n');
  console.log('ID | 名称 | 来源科室 | 严重程度 | 类型');
  console.log('---|------|----------|----------|------');

  for (const event of defaultEvents) {
    const severityLabel = getSeverityLabel(event.severity);
    const typeLabel = getTypeLabel(event.type);
    console.log(
      `${event.id} | ${event.name} | ${event.sourceDept} | ${severityLabel} | ${typeLabel}`
    );
  }
  console.log('');
}

/**
 * 获取严重程度标签
 */
function getSeverityLabel(severity: string): string {
  switch (severity) {
    case 'critical': return '严重';
    case 'high': return '高';
    case 'medium': return '中';
    case 'low': return '低';
    default: return severity;
  }
}

/**
 * 获取事件类型标签
 */
function getTypeLabel(type: string): string {
  switch (type) {
    case 'indicator_anomaly': return '指标异常';
    case 'defect_record': return '缺陷记录';
    case 'rectification_notice': return '整改通知';
    case 'complaint': return '投诉';
    case 'adverse_event': return '不良事件';
    default: return type;
  }
}

/**
 * 解析时间窗口字符串
 */
function parseWindows(windowsStr: string): number[] {
  return windowsStr.split(',').map(w => parseInt(w.trim(), 10)).filter(w => !isNaN(w) && w > 0);
}

/**
 * 运行模拟
 */
function runSimulation(
  eventId: string,
  iterations: number,
  windows: number[],
  outputPath?: string
): SimulationResult {
  // 查找事件
  let seedEvent: QCCauseEvent | undefined;

  // 先尝试从默认事件中查找
  seedEvent = defaultEvents.find(e => e.id === eventId);

  // 如果没找到，尝试作为文件路径加载
  if (!seedEvent) {
    try {
      const events = DataLoader.loadEventsFromJson(eventId);
      if (events.length > 0) {
        seedEvent = events[0];
      }
    } catch {
      // 不是文件路径，继续使用默认事件
    }
  }

  // 如果仍然没找到，使用第一个默认事件
  if (!seedEvent) {
    console.warn(`警告: 未找到事件 ${eventId}，使用第一个默认事件`);
    seedEvent = defaultEvents[0];
  }

  console.log(`\n开始模拟:`);
  console.log(`  事件: ${seedEvent.name}`);
  console.log(`  迭代次数: ${iterations}`);
  console.log(`  时间窗口: ${windows.join(', ')} 周`);

  // 获取图的邻接表数据
  const graphData = defaultGraph.toData ? defaultGraph.toData() : {
    nodes: defaultGraph.getAllNodes().map(n => ({ ...n })),
    edges: defaultGraph.getAllEdges().map(e => ({ ...e }))
  };

  // 创建模拟配置
  const config: SimulationConfig = {
    iterations,
    timeWindows: windows,
    causalGraph: graphData,
    seedEvent,
    seed: Date.now()
  };

  // 运行模拟
  const simulator = new MonteCarloSimulator(config);
  const result = simulator.runSimulation();

  console.log(`\n模拟完成!`);
  console.log(`  耗时: ${result.metadata.durationMs}ms`);
  console.log(`  受影响节点数: ${result.nodeImpacts.filter(n => n.probability > 0).length}`);

  // 计算影响评分
  const impactScorer = new ImpactScorer(defaultGraph);
  const { rankedNodes, deptSummaries, aggregatedScores } = impactScorer.calculateFromSimulation(result);

  console.log(`\nTop 5 高风险节点:`);
  const top5 = rankedNodes.slice(0, 5);
  for (const node of top5) {
    console.log(`  ${node.rank}. ${node.nodeName} (${(node.probability * 100).toFixed(1)}%)`);
  }

  console.log(`\n各时间窗口聚合评分:`);
  for (const score of aggregatedScores) {
    console.log(`  第${score.timeWindow}周: ${score.score.toFixed(1)}分 (${score.riskLevel})`);
  }

  // 如果指定了输出路径，保存结果
  if (outputPath) {
    DataLoader.exportResultsToJson(result, outputPath);
    console.log(`\n结果已保存到: ${outputPath}`);
  }

  return result;
}

/**
 * 生成 HTML 报告
 */
function generateReport(inputPath: string, outputPath: string): void {
  console.log(`\n从 ${inputPath} 加载模拟结果...`);

  // 加载 JSON 结果
  const jsonContent = fs.readFileSync(inputPath, 'utf-8');
  const result: SimulationResult = JSON.parse(jsonContent);

  // 重建 CausalGraph
  const graph = CausalGraph.fromData(result.config.causalGraph);

  // 创建 ImpactScorer 并计算评分
  const impactScorer = new ImpactScorer(graph);
  const scoring = impactScorer.calculateFromSimulation(result);

  // 生成 HTML 报告
  const reporter = new HtmlReporter(result.config, result);
  const html = reporter.generateReport();

  // 写入文件
  fs.writeFileSync(outputPath, html, 'utf-8');
  console.log(`HTML 报告已生成: ${outputPath}`);
}

/**
 * 导出结果
 */
function exportResults(
  inputPath: string,
  format: 'csv' | 'json',
  outputPath: string
): void {
  console.log(`\n从 ${inputPath} 加载模拟结果...`);

  // 加载 JSON 结果
  const jsonContent = fs.readFileSync(inputPath, 'utf-8');
  const result: SimulationResult = JSON.parse(jsonContent);

  // 导出
  if (format === 'csv') {
    DataLoader.exportResultsToCsv(result, outputPath);
    console.log(`CSV 已导出: ${outputPath}`);
  } else {
    DataLoader.exportResultsToJson(result, outputPath);
    console.log(`JSON 已导出: ${outputPath}`);
  }
}

/**
 * 交互模式
 */
async function interactiveMode(): Promise<void> {
  console.log('\n========== 质控事件影响传导模拟器 - 交互模式 ==========\n');

  // 选择事件
  console.log('请选择要模拟的质控事件：\n');
  listEvents();

  const readline = await import('readline');
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  const question = (prompt: string): Promise<string> => {
    return new Promise(resolve => rl.question(prompt, resolve));
  };

  // 获取事件选择
  let eventId = await question('请输入事件ID (默认: event-infection-spike): ');
  if (!eventId.trim()) {
    eventId = 'event-infection-spike';
  }

  // 获取迭代次数
  let iterationsStr = await question('请输入模拟迭代次数 (默认: 1000): ');
  const iterations = parseInt(iterationsStr) || 1000;

  // 获取时间窗口
  let windowsStr = await question('请输入时间窗口，用逗号分隔 (默认: 3,6,12): ');
  const windows = windowsStr.trim() ? parseWindows(windowsStr) : [3, 6, 12];

  // 获取输出路径
  const outputPath = await question('请输入结果输出路径 (默认: data/interactive-result.json): ');
  const finalOutputPath = outputPath.trim() || 'data/interactive-result.json';

  // 获取是否生成报告
  let generateHtml = await question('是否生成 HTML 报告? (y/N): ');
  const shouldGenerateHtml = generateHtml.trim().toLowerCase() === 'y';

  rl.close();

  console.log('');

  // 运行模拟
  const result = runSimulation(eventId, iterations, windows, finalOutputPath);

  // 生成 HTML 报告
  if (shouldGenerateHtml) {
    const htmlPath = finalOutputPath.replace('.json', '.html');
    generateReport(finalOutputPath, htmlPath);
  }
}

/**
 * 主函数
 */
function main() {
  const program = new Command();

  program
    .name('qc-impact-simulator')
    .description('质控事件影响传导模拟器 - 将质控事件建模为因果传导网络，用蒙特卡洛模拟预测影响')
    .version('1.0.0');

  // list-events 命令
  program
    .command('list-events')
    .description('列出所有可用的质控事件')
    .action(() => {
      listEvents();
    });

  // simulate 命令
  program
    .command('simulate')
    .description('运行质控事件影响模拟')
    .requiredOption('-e, --event <id>', '事件ID或事件文件路径')
    .option('-i, --iterations <number>', '模拟迭代次数', '1000')
    .option('-w, --windows <windows>', '时间窗口，用逗号分隔', '3,6,12')
    .option('-o, --output <path>', '结果输出路径 (JSON格式)')
    .action((options) => {
      const iterations = parseInt(options.iterations) || 1000;
      const windows = parseWindows(options.windows);
      runSimulation(options.event, iterations, windows, options.output);
    });

  // report 命令
  program
    .command('report')
    .description('从模拟结果生成 HTML 报告')
    .requiredOption('-i, --input <path>', '模拟结果文件路径 (JSON)')
    .requiredOption('-o, --output <path>', 'HTML 报告输出路径')
    .action((options) => {
      generateReport(options.input, options.output);
    });

  // export 命令
  program
    .command('export')
    .description('导出模拟结果为 CSV 或 JSON')
    .requiredOption('-i, --input <path>', '模拟结果文件路径 (JSON)')
    .requiredOption('-f, --format <format>', '输出格式 (csv|json)')
    .requiredOption('-o, --output <path>', '输出文件路径')
    .action((options) => {
      const format = options.format.toLowerCase() as 'csv' | 'json';
      if (format !== 'csv' && format !== 'json') {
        console.error('错误: 格式必须是 csv 或 json');
        process.exit(1);
      }
      exportResults(options.input, format, options.output);
    });

  // interactive 命令
  program
    .command('interactive')
    .description('启动交互式问答模式')
    .action(() => {
      interactiveMode().catch(err => {
        console.error('交互模式错误:', err);
        process.exit(1);
      });
    });

  program.parse(process.argv);

  // 如果没有任何命令，打印帮助
  if (process.argv.length === 2) {
    program.help();
  }
}

// 导出供 bin 调用
export { main, listEvents, runSimulation, generateReport, exportResults, interactiveMode };

// 直接运行时执行主函数
main();