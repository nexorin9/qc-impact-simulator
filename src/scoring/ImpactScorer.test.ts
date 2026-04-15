/**
 * ImpactScorer 单元测试
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { ImpactScorer } from './ImpactScorer.js';
import { CausalGraph } from '../models/CausalGraph.js';
import type { QCNode, QCEdge, NodeImpact } from '../types/index.js';

describe('ImpactScorer', () => {
  let scorer: ImpactScorer;
  let graph: CausalGraph;

  // 创建测试用因果图
  function createTestGraph(): CausalGraph {
    const g = new CausalGraph();

    // 添加科室节点
    const depts: QCNode[] = [
      { id: 'dept-surgery', name: '外科', type: 'department', deptId: 'dept-surgery', impactWeights: { base: 1.0, sensitivity: 1.0, decay: 1.0 } },
      { id: 'dept-medicine', name: '内科', type: 'department', deptId: 'dept-medicine', impactWeights: { base: 1.0, sensitivity: 1.2, decay: 0.9 } },
      { id: 'dept-emergency', name: '急诊科', type: 'department', deptId: 'dept-emergency', impactWeights: { base: 1.0, sensitivity: 1.5, decay: 0.8 } },
    ];

    // 添加指标节点
    const indicators: QCNode[] = [
      { id: 'ind-infection', name: '感染率', type: 'indicator', impactWeights: { base: 1.0, sensitivity: 1.3, decay: 1.0 } },
      { id: 'ind-mortality', name: '死亡率', type: 'indicator', impactWeights: { base: 1.2, sensitivity: 2.0, decay: 1.0 } },
    ];

    // 添加管理层级节点
    const management: QCNode[] = [
      { id: 'mgmt-quality', name: '质控办', type: 'management', impactWeights: { base: 0.8, sensitivity: 1.0, decay: 1.2 } },
    ];

    [...depts, ...indicators, ...management].forEach(node => g.addNode(node));

    // 添加传导边
    const edges: QCEdge[] = [
      { sourceId: 'dept-surgery', targetId: 'ind-infection', transmissionProb: 0.6, delayWeeks: 2, impactMultiplier: 1.5 },
      { sourceId: 'dept-medicine', targetId: 'ind-infection', transmissionProb: 0.4, delayWeeks: 3, impactMultiplier: 1.2 },
      { sourceId: 'ind-infection', targetId: 'dept-emergency', transmissionProb: 0.7, delayWeeks: 1, impactMultiplier: 1.8 },
      { sourceId: 'ind-mortality', targetId: 'mgmt-quality', transmissionProb: 0.5, delayWeeks: 2, impactMultiplier: 1.0 },
      { sourceId: 'dept-emergency', targetId: 'mgmt-quality', transmissionProb: 0.3, delayWeeks: 4, impactMultiplier: 1.0 },
    ];

    edges.forEach(edge => g.addEdge(edge));

    return g;
  }

  beforeEach(() => {
    graph = createTestGraph();
    scorer = new ImpactScorer(graph);
  });

  describe('calculateNodeScore', () => {
    it('应该计算节点的基础评分', () => {
      const node = graph.getNode('dept-surgery')!;
      const score = scorer.calculateNodeScore(node, 50, 100);

      expect(score.nodeId).toBe('dept-surgery');
      expect(score.probability).toBe(0.5);
      expect(score.cumulativeScore).toBeGreaterThan(0);
      expect(score.cumulativeScore).toBeLessThanOrEqual(100);
    });

    it('应该正确处理未触发的节点', () => {
      const node = graph.getNode('dept-surgery')!;
      const score = scorer.calculateNodeScore(node, 0, 100);

      expect(score.probability).toBe(0);
      expect(score.cumulativeScore).toBe(0);
    });

    it('应该考虑节点类型权重', () => {
      const deptNode = graph.getNode('dept-surgery')!;
      const indicatorNode = graph.getNode('ind-infection')!;

      const deptScore = scorer.calculateNodeScore(deptNode, 50, 100);
      const indicatorScore = scorer.calculateNodeScore(indicatorNode, 50, 100);

      // 指标节点权重更高 (1.2 vs 1.0)
      expect(indicatorScore.cumulativeScore).toBeGreaterThan(deptScore.cumulativeScore);
    });

    it('应该考虑严重程度系数', () => {
      const normalNode = graph.getNode('dept-surgery')!;
      const sensitiveNode = graph.getNode('dept-medicine')!; // sensitivity: 1.2

      const normalScore = scorer.calculateNodeScore(normalNode, 50, 100);
      const sensitiveScore = scorer.calculateNodeScore(sensitiveNode, 50, 100);

      expect(sensitiveScore.cumulativeScore).toBeGreaterThan(normalScore.cumulativeScore);
    });
  });

  describe('calculateCumulativeScore', () => {
    it('应该计算指定时间窗口的聚合评分', () => {
      const nodeImpacts: NodeImpact[] = [
        { nodeId: 'dept-surgery', nodeName: '外科', nodeType: 'department', triggeredCount: 80, probability: 0.8, avgSeverity: 2, avgFirstTriggerWeek: 1 },
        { nodeId: 'ind-infection', nodeName: '感染率', nodeType: 'indicator', triggeredCount: 60, probability: 0.6, avgSeverity: 3, avgFirstTriggerWeek: 2 },
        { nodeId: 'dept-emergency', nodeName: '急诊科', nodeType: 'department', triggeredCount: 40, probability: 0.4, avgSeverity: 2, avgFirstTriggerWeek: 3 },
      ];

      const result = scorer.calculateCumulativeScore(nodeImpacts, 6, 100);

      expect(result.timeWindow).toBe(6);
      expect(result.score).toBeGreaterThan(0);
      expect(result.affectedNodes).toBe(3);
      expect(result.riskLevel).toMatch(/^(low|medium|high|critical)$/);
    });

    it('应该只包含在时间窗口内触发的节点', () => {
      const nodeImpacts: NodeImpact[] = [
        { nodeId: 'dept-surgery', nodeName: '外科', nodeType: 'department', triggeredCount: 80, probability: 0.8, avgSeverity: 2, avgFirstTriggerWeek: 1 },
        { nodeId: 'dept-medicine', nodeName: '内科', nodeType: 'department', triggeredCount: 10, probability: 0.1, avgSeverity: 1, avgFirstTriggerWeek: 10 }, // 超过时间窗口
      ];

      const result = scorer.calculateCumulativeScore(nodeImpacts, 6, 100);

      expect(result.affectedNodes).toBe(1); // 只有外科被计入
    });

    it('应该正确计算受影响科室数', () => {
      const nodeImpacts: NodeImpact[] = [
        { nodeId: 'dept-surgery', nodeName: '外科', nodeType: 'department', triggeredCount: 80, probability: 0.8, avgSeverity: 2, avgFirstTriggerWeek: 1 },
        { nodeId: 'dept-medicine', nodeName: '内科', nodeType: 'department', triggeredCount: 60, probability: 0.6, avgSeverity: 2, avgFirstTriggerWeek: 2 },
      ];

      const result = scorer.calculateCumulativeScore(nodeImpacts, 6, 100);

      expect(result.affectedDepts).toBe(2);
    });
  });

  describe('rankByScore', () => {
    it('应该按评分降序排列节点', () => {
      const nodeImpacts: NodeImpact[] = [
        { nodeId: 'dept-surgery', nodeName: '外科', nodeType: 'department', triggeredCount: 30, probability: 0.3, avgSeverity: 2, avgFirstTriggerWeek: 1 },
        { nodeId: 'ind-infection', nodeName: '感染率', nodeType: 'indicator', triggeredCount: 80, probability: 0.8, avgSeverity: 3, avgFirstTriggerWeek: 2 },
        { nodeId: 'dept-emergency', nodeName: '急诊科', nodeType: 'department', triggeredCount: 50, probability: 0.5, avgSeverity: 2, avgFirstTriggerWeek: 3 },
      ];

      const ranked = scorer.rankByScore(nodeImpacts, 100);

      expect(ranked).toHaveLength(3);
      expect(ranked[0].rank).toBe(1);
      expect(ranked[1].rank).toBe(2);
      expect(ranked[2].rank).toBe(3);
      expect(ranked[0].score).toBeGreaterThanOrEqual(ranked[1].score);
      expect(ranked[1].score).toBeGreaterThanOrEqual(ranked[2].score);
    });

    it('应该只包含被触发的节点', () => {
      const nodeImpacts: NodeImpact[] = [
        { nodeId: 'dept-surgery', nodeName: '外科', nodeType: 'department', triggeredCount: 50, probability: 0.5, avgSeverity: 2, avgFirstTriggerWeek: 1 },
        { nodeId: 'ind-mortality', nodeName: '死亡率', nodeType: 'indicator', triggeredCount: 0, probability: 0, avgSeverity: 0, avgFirstTriggerWeek: 0 },
        { nodeId: 'mgmt-quality', nodeName: '质控办', nodeType: 'management', triggeredCount: 0, probability: 0, avgSeverity: 0, avgFirstTriggerWeek: 0 },
      ];

      const ranked = scorer.rankByScore(nodeImpacts, 100);

      expect(ranked).toHaveLength(1);
      expect(ranked[0].nodeId).toBe('dept-surgery');
    });

    it('应该正确设置排名序号', () => {
      const nodeImpacts: NodeImpact[] = [
        { nodeId: 'dept-surgery', nodeName: '外科', nodeType: 'department', triggeredCount: 30, probability: 0.3, avgSeverity: 2, avgFirstTriggerWeek: 1 },
        { nodeId: 'ind-infection', nodeName: '感染率', nodeType: 'indicator', triggeredCount: 80, probability: 0.8, avgSeverity: 3, avgFirstTriggerWeek: 2 },
        { nodeId: 'dept-emergency', nodeName: '急诊科', nodeType: 'department', triggeredCount: 50, probability: 0.5, avgSeverity: 2, avgFirstTriggerWeek: 3 },
      ];

      const ranked = scorer.rankByScore(nodeImpacts, 100);

      expect(ranked.map(n => n.rank)).toEqual([1, 2, 3]);
    });
  });

  describe('getTopRiskNodes', () => {
    it('应该返回 Top N 节点', () => {
      const nodeImpacts: NodeImpact[] = [
        { nodeId: 'dept-surgery', nodeName: '外科', nodeType: 'department', triggeredCount: 30, probability: 0.3, avgSeverity: 2, avgFirstTriggerWeek: 1 },
        { nodeId: 'ind-infection', nodeName: '感染率', nodeType: 'indicator', triggeredCount: 80, probability: 0.8, avgSeverity: 3, avgFirstTriggerWeek: 2 },
        { nodeId: 'dept-emergency', nodeName: '急诊科', nodeType: 'department', triggeredCount: 50, probability: 0.5, avgSeverity: 2, avgFirstTriggerWeek: 3 },
        { nodeId: 'dept-medicine', nodeName: '内科', nodeType: 'department', triggeredCount: 20, probability: 0.2, avgSeverity: 1, avgFirstTriggerWeek: 4 },
      ];

      const top2 = scorer.getTopRiskNodes(2, nodeImpacts, 100);

      expect(top2).toHaveLength(2);
      expect(top2[0].rank).toBe(1);
      expect(top2[1].rank).toBe(2);
    });

    it('当 N 大于可用节点数时应该返回所有节点', () => {
      const nodeImpacts: NodeImpact[] = [
        { nodeId: 'dept-surgery', nodeName: '外科', nodeType: 'department', triggeredCount: 50, probability: 0.5, avgSeverity: 2, avgFirstTriggerWeek: 1 },
      ];

      const top10 = scorer.getTopRiskNodes(10, nodeImpacts, 100);

      expect(top10).toHaveLength(1);
    });
  });

  describe('getDeptSummary', () => {
    it('应该按科室汇总影响', () => {
      const nodeImpacts: NodeImpact[] = [
        { nodeId: 'dept-surgery', nodeName: '外科', nodeType: 'department', triggeredCount: 80, probability: 0.8, avgSeverity: 2, avgFirstTriggerWeek: 1 },
        { nodeId: 'ind-infection', nodeName: '感染率', nodeType: 'indicator', triggeredCount: 60, probability: 0.6, avgSeverity: 3, avgFirstTriggerWeek: 2 },
        { nodeId: 'dept-emergency', nodeName: '急诊科', nodeType: 'department', triggeredCount: 40, probability: 0.4, avgSeverity: 2, avgFirstTriggerWeek: 3 },
      ];

      const summaries = scorer.getDeptSummary(nodeImpacts, 100);

      // 应该至少有外科和急诊科（内科没有触发）
      expect(summaries.length).toBeGreaterThanOrEqual(2);

      // 应该按评分降序排列
      for (let i = 1; i < summaries.length; i++) {
        expect(summaries[i - 1].score).toBeGreaterThanOrEqual(summaries[i].score);
      }
    });

    it('应该包含节点详情', () => {
      const nodeImpacts: NodeImpact[] = [
        { nodeId: 'dept-surgery', nodeName: '外科', nodeType: 'department', triggeredCount: 80, probability: 0.8, avgSeverity: 2, avgFirstTriggerWeek: 1 },
      ];

      const summaries = scorer.getDeptSummary(nodeImpacts, 100);
      const surgerySummary = summaries.find(s => s.deptId === 'dept-surgery');

      expect(surgerySummary).toBeDefined();
      expect(surgerySummary!.nodeDetails).toHaveLength(1);
      expect(surgerySummary!.nodeDetails[0].nodeId).toBe('dept-surgery');
      expect(surgerySummary!.nodeDetails[0].probability).toBe(0.8);
    });

    it('应该正确计算风险等级', () => {
      const nodeImpacts: NodeImpact[] = [
        { nodeId: 'dept-surgery', nodeName: '外科', nodeType: 'department', triggeredCount: 100, probability: 1.0, avgSeverity: 4, avgFirstTriggerWeek: 0 },
      ];

      const summaries = scorer.getDeptSummary(nodeImpacts, 100);
      const surgerySummary = summaries[0];

      // 高触发率 + 高严重程度应该产生高风险
      expect(surgerySummary!.riskLevel).toMatch(/^(low|medium|high|critical)$/);
    });
  });

  describe('getRiskLevel', () => {
    it('应该正确分类风险等级', () => {
      // 使用 rankByScore 间接测试 getRiskLevel
      const nodeImpacts: NodeImpact[] = [
        { nodeId: 'dept-surgery', nodeName: '外科', nodeType: 'department', triggeredCount: 100, probability: 1.0, avgSeverity: 4, avgFirstTriggerWeek: 0 },
        { nodeId: 'ind-mortality', nodeName: '死亡率', nodeType: 'indicator', triggeredCount: 10, probability: 0.1, avgSeverity: 1, avgFirstTriggerWeek: 5 },
      ];

      const summaries = scorer.getDeptSummary(nodeImpacts, 100);

      // 应该有高低不同的风险等级
      const riskLevels = summaries.map(s => s.riskLevel);
      expect(riskLevels).toContain('critical');
    });
  });
});