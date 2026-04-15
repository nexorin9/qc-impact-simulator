/**
 * 质控事件影响传导模拟器 - 主入口
 * 整合所有核心模块，提供统一的运行接口
 */

export { CausalGraph } from './models/CausalGraph.js';
export { MonteCarloSimulator } from './simulator/MonteCarloSimulator.js';
export { ImpactScorer } from './scoring/ImpactScorer.js';
export { HtmlReporter } from './reporters/HtmlReporter.js';
export { DataLoader } from './loaders/DataLoader.js';
export { SyntheticDataGenerator, defaultHospitalData } from './data/SyntheticDataGenerator.js';

export type {
  SimulationConfig,
  SimulationResult,
  QCCauseEvent,
  QCNode,
  QCEdge,
  NodeImpact,
  TimelineEntry,
  AggregatedScore,
  ImpactScore,
  RankedNode,
  DeptSummary,
  ValidationResult,
  AdjacencyList,
  AdjacencyListMap,
  QCSeverity,
  QCEventType,
  QCNodeType
} from './types/index.js';

import type { SimulationConfig, SimulationResult } from './types/index.js';
import { MonteCarloSimulator } from './simulator/MonteCarloSimulator.js';
import { ImpactScorer } from './scoring/ImpactScorer.js';
import { CausalGraph } from './models/CausalGraph.js';

/**
 * 运行模拟
 * @param config 模拟配置
 * @returns 模拟结果
 */
export function runSimulation(config: SimulationConfig): SimulationResult {
  const simulator = new MonteCarloSimulator(config);
  return simulator.runSimulation();
}

/**
 * 生成完整报告（模拟 + HTML 报告）
 * @param config 模拟配置
 * @returns HTML 报告字符串
 */
export function generateFullReport(config: SimulationConfig): string {
  // 运行模拟
  const simulator = new MonteCarloSimulator(config);
  const result = simulator.runSimulation();

  // 创建 ImpactScorer 计算评分
  const graph = CausalGraph.fromData(config.causalGraph);
  const scorer = new ImpactScorer(graph);
  scorer.calculateFromSimulation(result);

  // 生成 HTML 报告
  const { HtmlReporter } = require('./reporters/HtmlReporter.js');
  const reporter = new HtmlReporter(config, result);
  return reporter.generateReport();
}

/**
 * 从默认数据运行模拟
 * @param eventId 事件ID
 * @param iterations 迭代次数
 * @param timeWindows 时间窗口数组
 * @returns 模拟结果
 */
export function runSimulationWithDefaults(
  eventId: string,
  iterations: number = 1000,
  timeWindows: number[] = [3, 6, 12]
): SimulationResult {
  const { defaultHospitalData } = require('./data/SyntheticDataGenerator.js');
  const { graph, events } = defaultHospitalData;

  const seedEvent = events.find((e: any) => e.id === eventId) || events[0];

  const config: SimulationConfig = {
    iterations,
    timeWindows,
    causalGraph: graph.toData(),
    seedEvent,
    seed: Date.now()
  };

  return runSimulation(config);
}

/**
 * 从默认数据生成完整报告
 * @param eventId 事件ID
 * @param iterations 迭代次数
 * @param timeWindows 时间窗口数组
 * @returns HTML 报告字符串
 */
export function generateFullReportWithDefaults(
  eventId: string,
  iterations: number = 1000,
  timeWindows: number[] = [3, 6, 12]
): string {
  const { defaultHospitalData } = require('./data/SyntheticDataGenerator.js');
  const { graph, events } = defaultHospitalData;

  const seedEvent = events.find((e: any) => e.id === eventId) || events[0];

  const config: SimulationConfig = {
    iterations,
    timeWindows,
    causalGraph: graph.toData(),
    seedEvent,
    seed: Date.now()
  };

  return generateFullReport(config);
}