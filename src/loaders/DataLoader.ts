/**
 * 数据加载器
 * 支持从 JSON 文件加载因果图和种子事件，支持 CSV/JSON 格式导出结果
 */

import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import type {
  QCCauseEvent,
  QCNode,
  QCEdge,
  SimulationResult,
  ValidationResult,
  NodeImpact,
  AggregatedScore,
  TimelineEntry
} from '../types/index.js';
import { CausalGraph } from '../models/CausalGraph.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * JSON 文件加载数据格式
 */
interface CausalGraphJson {
  nodes: QCNode[];
  edges: QCEdge[];
}

interface EventsJson {
  events: QCCauseEvent[];
}

/**
 * 数据加载器类
 */
export class DataLoader {
  /**
   * 从 JSON 文件加载因果图
   */
  static loadCausalGraphFromJson(filePath: string): CausalGraph {
    const absolutePath = this.resolvePath(filePath);

    let data: CausalGraphJson;
    try {
      const content = readFileSync(absolutePath, 'utf-8');
      data = JSON.parse(content);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new Error(`文件不存在: ${absolutePath}`);
      }
      throw new Error(`读取文件失败: ${(error as Error).message}`);
    }

    // 验证数据结构
    if (!data.nodes || !Array.isArray(data.nodes)) {
      throw new Error('JSON 数据缺少 nodes 数组');
    }
    if (!data.edges || !Array.isArray(data.edges)) {
      throw new Error('JSON 数据缺少 edges 数组');
    }

    // 验证节点数据
    for (const node of data.nodes) {
      if (!node.id || !node.name || !node.type) {
        throw new Error(`节点数据不完整: ${JSON.stringify(node)}`);
      }
      if (!['department', 'indicator', 'management'].includes(node.type)) {
        throw new Error(`节点类型无效: ${node.type}`);
      }
    }

    // 验证边数据
    for (const edge of data.edges) {
      if (!edge.sourceId || !edge.targetId) {
        throw new Error(`边数据不完整: ${JSON.stringify(edge)}`);
      }
      if (typeof edge.transmissionProb !== 'number' ||
          edge.transmissionProb < 0 || edge.transmissionProb > 1) {
        throw new Error(`边的传导概率无效: ${edge.transmissionProb}`);
      }
    }

    // 使用 CausalGraph.fromData 构建图
    return CausalGraph.fromData(data);
  }

  /**
   * 从 JSON 文件加载质控事件列表
   */
  static loadEventsFromJson(filePath: string): QCCauseEvent[] {
    const absolutePath = this.resolvePath(filePath);

    let data: EventsJson;
    try {
      const content = readFileSync(absolutePath, 'utf-8');
      data = JSON.parse(content);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new Error(`文件不存在: ${absolutePath}`);
      }
      throw new Error(`读取文件失败: ${(error as Error).message}`);
    }

    if (!data.events || !Array.isArray(data.events)) {
      throw new Error('JSON 数据缺少 events 数组');
    }

    // 验证每个事件
    for (const event of data.events) {
      if (!event.id || !event.name || !event.sourceDept || !event.severity || !event.type) {
        throw new Error(`事件数据不完整: ${JSON.stringify(event)}`);
      }
      if (!['low', 'medium', 'high', 'critical'].includes(event.severity)) {
        throw new Error(`事件严重程度无效: ${event.severity}`);
      }
    }

    // 转换日期字符串为 Date 对象
    return data.events.map(event => ({
      ...event,
      createdAt: new Date(event.createdAt)
    }));
  }

  /**
   * 将模拟结果导出为 CSV 文件
   */
  static exportResultsToCsv(results: SimulationResult, outputPath: string): void {
    const absolutePath = this.resolvePath(outputPath);

    const lines: string[] = [];

    // 1. 基本信息区段
    lines.push('# 质控事件影响传导模拟结果');
    lines.push(`# 事件ID,${this.escapeCsv(results.eventId)}`);
    lines.push(`# 事件名称,${this.escapeCsv(results.eventName)}`);
    lines.push(`# 模拟迭代次数,${results.metadata.iterationsRun}`);
    lines.push(`# 模拟耗时,${results.metadata.durationMs}ms`);
    lines.push(`# 模拟时间,${typeof results.metadata.timestamp === 'string' ? results.metadata.timestamp : results.metadata.timestamp.toISOString()}`);
    lines.push('');

    // 2. 各时间窗口聚合评分
    lines.push('# 各时间窗口聚合评分');
    lines.push('时间窗口(周),综合评分,风险等级,受影响节点数,受影响科室数');
    for (const score of results.aggregatedScores) {
      lines.push([
        score.timeWindow,
        score.score.toFixed(2),
        score.riskLevel,
        score.affectedNodes,
        score.affectedDepts
      ].join(','));
    }
    lines.push('');

    // 3. 节点影响详情
    lines.push('# 节点影响详情');
    lines.push('排名,节点ID,节点名称,节点类型,触发次数,触发概率,平均严重程度,首次触发周数');
    const sortedImpacts = [...results.nodeImpacts].sort((a, b) => b.probability - a.probability);
    sortedImpacts.forEach((impact, index) => {
      lines.push([
        index + 1,
        this.escapeCsv(impact.nodeId),
        this.escapeCsv(impact.nodeName),
        impact.nodeType,
        impact.triggeredCount,
        (impact.probability * 100).toFixed(2) + '%',
        impact.avgSeverity.toFixed(2),
        impact.avgFirstTriggerWeek.toFixed(2)
      ].join(','));
    });
    lines.push('');

    // 4. 时间线扩散情况
    lines.push('# 时间线扩散情况');
    lines.push('周数,新增触发数,累计触发数');
    for (const entry of results.timeline) {
      lines.push([
        entry.week,
        entry.newTriggeredCount,
        entry.cumulativeTriggeredCount
      ].join(','));
    }

    try {
      writeFileSync(absolutePath, '\ufeff' + lines.join('\n'), 'utf-8');
    } catch (error) {
      throw new Error(`写入 CSV 文件失败: ${(error as Error).message}`);
    }
  }

  /**
   * 将模拟结果导出为 JSON 文件
   */
  static exportResultsToJson(results: SimulationResult, outputPath: string): void {
    const absolutePath = this.resolvePath(outputPath);

    try {
      // 序列化时将 Date 转换为 ISO 字符串
      const serializable = {
        ...results,
        metadata: {
          ...results.metadata,
          timestamp: results.metadata.timestamp.toISOString()
        }
      };
      const json = JSON.stringify(serializable, null, 2);
      writeFileSync(absolutePath, json, 'utf-8');
    } catch (error) {
      throw new Error(`写入 JSON 文件失败: ${(error as Error).message}`);
    }
  }

  /**
   * 验证图的完整性
   */
  static validateGraphIntegrity(graph: CausalGraph): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    const nodes = graph.getAllNodes();
    const edges = graph.getAllEdges();

    // 检查空图
    if (nodes.length === 0) {
      errors.push('图中没有任何节点');
      return { valid: false, errors, warnings };
    }

    if (edges.length === 0) {
      warnings.push('图中没有任何边');
    }

    // 检查孤立节点
    const nodeIds = new Set(nodes.map(n => n.id));
    for (const node of nodes) {
      const inEdges = graph.getInEdges(node.id);
      const outEdges = graph.getOutEdges(node.id);

      if (inEdges.length === 0 && outEdges.length === 0) {
        warnings.push(`节点 ${node.id} (${node.name}) 是孤立节点，没有任何连接`);
      }
    }

    // 检查边的节点是否存在
    for (const edge of edges) {
      if (!nodeIds.has(edge.sourceId)) {
        errors.push(`边的源节点 ${edge.sourceId} 不存在`);
      }
      if (!nodeIds.has(edge.targetId)) {
        errors.push(`边的目标节点 ${edge.targetId} 不存在`);
      }
    }

    // 检查自环
    for (const edge of edges) {
      if (edge.sourceId === edge.targetId) {
        warnings.push(`边 ${edge.sourceId}->${edge.targetId} 是自环`);
      }
    }

    // 检查传导概率范围
    for (const edge of edges) {
      if (edge.transmissionProb < 0 || edge.transmissionProb > 1) {
        errors.push(`边 ${edge.sourceId}->${edge.targetId} 的传导概率超出范围 [0,1]: ${edge.transmissionProb}`);
      }
      if (edge.delayWeeks < 0) {
        errors.push(`边 ${edge.sourceId}->${edge.targetId} 的传导延迟为负数: ${edge.delayWeeks}`);
      }
    }

    // 检查节点权重
    for (const node of nodes) {
      if (node.impactWeights) {
        if (node.impactWeights.base < 0 || node.impactWeights.base > 1) {
          warnings.push(`节点 ${node.id} 的基础权重超出范围 [0,1]: ${node.impactWeights.base}`);
        }
        if (node.impactWeights.sensitivity < 0 || node.impactWeights.sensitivity > 1) {
          warnings.push(`节点 ${node.id} 的敏感度系数超出范围 [0,1]: ${node.impactWeights.sensitivity}`);
        }
        if (node.impactWeights.decay < 0 || node.impactWeights.decay > 1) {
          warnings.push(`节点 ${node.id} 的衰减系数超出范围 [0,1]: ${node.impactWeights.decay}`);
        }
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * 解析路径，支持相对路径和绝对路径
   */
  private static resolvePath(filePath: string): string {
    // 如果是绝对路径直接返回
    if (filePath.startsWith('/') || /^[a-zA-Z]:/.test(filePath)) {
      return filePath;
    }
    // 相对路径相对于项目根目录
    const projectRoot = join(__dirname, '..', '..');
    return join(projectRoot, filePath);
  }

  /**
   * 转义 CSV 特殊字符
   */
  private static escapeCsv(value: string): string {
    if (value.includes(',') || value.includes('"') || value.includes('\n')) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  }
}
