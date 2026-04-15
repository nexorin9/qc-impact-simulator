/**
 * 影响评分计算器
 * 根据模拟结果计算各节点的综合影响评分，支持多时间窗口
 */

import type {
  QCNode,
  NodeImpact,
  ImpactScore,
  AggregatedScore,
  RankedNode,
  DeptSummary,
  SimulationResult
} from '../types/index.js';
import { CausalGraph } from '../models/CausalGraph.js';

// 节点类型基础权重
const NODE_TYPE_WEIGHTS: Record<string, number> = {
  department: 1.0,
  indicator: 1.2,   // 指标节点权重略高（直接关联质控）
  management: 0.8    // 管理层级权重稍低
};

// 严重程度映射
const SEVERITY_VALUES: Record<string, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4
};

export class ImpactScorer {
  private graph: CausalGraph;

  constructor(graph: CausalGraph) {
    this.graph = graph;
  }

  /**
   * 计算单个节点的影响评分
   */
  calculateNodeScore(node: QCNode, impactedCount: number, totalIterations: number): ImpactScore {
    const probability = totalIterations > 0 ? impactedCount / totalIterations : 0;

    // 获取节点类型权重
    const typeWeight = NODE_TYPE_WEIGHTS[node.type] || 1.0;

    // 严重程度因子
    const severityFactor = node.impactWeights?.sensitivity || 1.0;

    // 传播衰减系数（越小表示越快衰减）
    const decayFactor = node.impactWeights?.decay || 1.0;

    // 基础权重
    const baseWeight = node.impactWeights?.base || 1.0;

    // 综合评分 = 概率 * 类型权重 * 严重程度 * 基础权重 * 衰减调整 * 100
    // 衰减调整：decayFactor 越小，说明该节点传导性越差，应降低影响
    const cumulativeScore = probability * typeWeight * severityFactor * baseWeight * (2 - decayFactor) * 100;

    return {
      nodeId: node.id,
      probability,
      severity: severityFactor,
      timeWindow: 0, // 单节点评分不涉及时间窗口
      cumulativeScore: Math.min(100, Math.round(cumulativeScore * 100) / 100)
    };
  }

  /**
   * 计算综合评分（基于节点影响数组）
   * @param nodeImpacts 节点影响数组
   * @param timeWindow 时间窗口
   * @param totalIterations 总迭代次数
   */
  calculateCumulativeScore(
    nodeImpacts: NodeImpact[],
    timeWindow: number,
    totalIterations: number
  ): AggregatedScore {
    // 筛选在该时间窗口内有影响的节点（avgFirstTriggerWeek <= timeWindow）
    const affectedNodes = nodeImpacts.filter(
      ni => ni.avgFirstTriggerWeek <= timeWindow && ni.triggeredCount > 0
    );

    // 计算综合评分
    let totalScore = 0;
    for (const ni of affectedNodes) {
      const node = this.graph.getNode(ni.nodeId);
      if (node) {
        const impactScore = this.calculateNodeScore(node, ni.triggeredCount, totalIterations);
        totalScore += impactScore.cumulativeScore;
      }
    }

    // 平均评分（考虑节点数量）
    const avgScore = affectedNodes.length > 0 ? totalScore / affectedNodes.length : 0;

    // 计算受影响节点数
    const affectedNodesCount = affectedNodes.length;

    // 计算受影响科室数
    const affectedDepts = new Set<string>();
    for (const ni of affectedNodes) {
      const node = this.graph.getNode(ni.nodeId);
      if (node?.deptId) {
        affectedDepts.add(node.deptId);
      }
    }

    // 综合评分：结合平均评分和影响范围
    const scopeBonus = Math.log2(affectedNodesCount + 1) * 5;
    const finalScore = Math.min(100, Math.round(avgScore + scopeBonus));

    return {
      timeWindow,
      score: finalScore,
      riskLevel: this.getRiskLevel(finalScore),
      affectedNodes: affectedNodesCount,
      affectedDepts: affectedDepts.size
    };
  }

  /**
   * 根据评分对节点排序
   */
  rankByScore(nodeImpacts: NodeImpact[], totalIterations: number): RankedNode[] {
    // 计算每个节点的综合评分
    const scoredNodes: RankedNode[] = [];

    for (const ni of nodeImpacts) {
      if (ni.triggeredCount <= 0) continue;

      const node = this.graph.getNode(ni.nodeId);
      if (!node) continue;

      const impactScore = this.calculateNodeScore(node, ni.triggeredCount, totalIterations);

      // 综合评分 = 触发概率 * 70% + 计算影响评分 * 30%
      const score = ni.probability * 0.7 + impactScore.cumulativeScore * 0.01 * 0.3;

      scoredNodes.push({
        rank: 0, // 稍后填充
        nodeId: ni.nodeId,
        nodeName: ni.nodeName,
        nodeType: ni.nodeType,
        score: Math.round(score * 100) / 100,
        probability: ni.probability,
        deptId: node.deptId
      });
    }

    // 按评分降序排序
    scoredNodes.sort((a, b) => b.score - a.score);

    // 填充排名
    scoredNodes.forEach((n, index) => {
      n.rank = index + 1;
    });

    return scoredNodes;
  }

  /**
   * 获取 Top N 高风险节点
   */
  getTopRiskNodes(n: number, nodeImpacts: NodeImpact[], totalIterations: number): RankedNode[] {
    const ranked = this.rankByScore(nodeImpacts, totalIterations);
    return ranked.slice(0, n);
  }

  /**
   * 按科室汇总影响
   */
  getDeptSummary(nodeImpacts: NodeImpact[], totalIterations: number): DeptSummary[] {
    // 按科室分组
    const deptMap = new Map<string, {
      nodes: NodeImpact[];
      deptName: string;
    }>();

    for (const ni of nodeImpacts) {
      const node = this.graph.getNode(ni.nodeId);
      if (!node) continue;

      const deptId = node.deptId || 'unknown';
      if (!deptMap.has(deptId)) {
        deptMap.set(deptId, {
          nodes: [],
          deptName: node.deptId ? node.name : '未知科室'
        });
      }
      deptMap.get(deptId)!.nodes.push(ni);
    }

    // 计算每个科室的汇总评分
    const summaries: DeptSummary[] = [];

    for (const [deptId, { nodes, deptName }] of deptMap) {
      // 计算该科室下受影响节点的影响评分
      const nodeDetails: DeptSummary['nodeDetails'] = [];
      let totalScore = 0;
      let affectedCount = 0;

      for (const ni of nodes) {
        const node = this.graph.getNode(ni.nodeId);
        if (!node) continue;

        if (ni.triggeredCount > 0) {
          const impactScore = this.calculateNodeScore(node, ni.triggeredCount, totalIterations);
          nodeDetails.push({
            nodeId: ni.nodeId,
            nodeName: ni.nodeName,
            probability: ni.probability,
            score: impactScore.cumulativeScore
          });
          totalScore += impactScore.cumulativeScore;
          affectedCount++;
        }
      }

      // 科室综合评分
      const avgScore = affectedCount > 0 ? totalScore / affectedCount : 0;
      // 考虑节点数量的加成
      const countBonus = Math.log2(affectedCount + 1) * 3;
      const finalScore = Math.min(100, Math.round(avgScore + countBonus));

      summaries.push({
        deptId,
        deptName,
        affectedNodes: affectedCount,
        score: finalScore,
        riskLevel: this.getRiskLevel(finalScore),
        nodeDetails
      });
    }

    // 按评分降序排序
    return summaries.sort((a, b) => b.score - a.score);
  }

  /**
   * 从 SimulationResult 计算所有评分
   */
  calculateFromSimulation(result: SimulationResult): {
    rankedNodes: RankedNode[];
    deptSummaries: DeptSummary[];
    aggregatedScores: AggregatedScore[];
  } {
    const { nodeImpacts, aggregatedScores: existingScores, config } = result;
    const totalIterations = config.iterations;

    // 重新计算各时间窗口的聚合评分
    const newAggregatedScores: AggregatedScore[] = [];
    for (const tw of config.timeWindows) {
      const score = this.calculateCumulativeScore(nodeImpacts, tw, totalIterations);
      newAggregatedScores.push(score);
    }

    return {
      rankedNodes: this.rankByScore(nodeImpacts, totalIterations),
      deptSummaries: this.getDeptSummary(nodeImpacts, totalIterations),
      aggregatedScores: newAggregatedScores
    };
  }

  /**
   * 根据评分获取风险等级
   */
  private getRiskLevel(score: number): 'low' | 'medium' | 'high' | 'critical' {
    if (score >= 80) return 'critical';
    if (score >= 60) return 'high';
    if (score >= 40) return 'medium';
    return 'low';
  }
}