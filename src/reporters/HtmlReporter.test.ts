/**
 * HtmlReporter 单元测试
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { HtmlReporter } from './HtmlReporter.js';
import type {
  SimulationResult,
  SimulationConfig,
  QCNode,
  QCEdge,
  QCCauseEvent,
  NodeImpact,
  TimelineEntry,
  AggregatedScore
} from '../types/index.js';

describe('HtmlReporter', () => {
  let reporter: HtmlReporter;
  let mockConfig: SimulationConfig;
  let mockResult: SimulationResult;

  beforeEach(() => {
    // 创建模拟数据
    const nodes: QCNode[] = [
      {
        id: 'dept-1',
        name: '内科',
        type: 'department',
        deptId: 'D001',
        impactWeights: { base: 1, sensitivity: 1.2, decay: 0.8 }
      },
      {
        id: 'dept-2',
        name: '外科',
        type: 'department',
        deptId: 'D002',
        impactWeights: { base: 1, sensitivity: 1.0, decay: 0.9 }
      },
      {
        id: 'indicator-1',
        name: '院内感染率',
        type: 'indicator',
        impactWeights: { base: 1.5, sensitivity: 1.3, decay: 0.7 }
      },
      {
        id: 'mgmt-1',
        name: '医务处',
        type: 'management',
        impactWeights: { base: 2, sensitivity: 1.5, decay: 0.6 }
      }
    ];

    const edges: QCEdge[] = [
      {
        sourceId: 'dept-1',
        targetId: 'indicator-1',
        transmissionProb: 0.6,
        delayWeeks: 2,
        impactMultiplier: 1.2
      },
      {
        sourceId: 'indicator-1',
        targetId: 'mgmt-1',
        transmissionProb: 0.7,
        delayWeeks: 1,
        impactMultiplier: 1.5
      },
      {
        sourceId: 'dept-2',
        targetId: 'indicator-1',
        transmissionProb: 0.4,
        delayWeeks: 3,
        impactMultiplier: 1.0
      }
    ];

    const seedEvent: QCCauseEvent = {
      id: 'event-1',
      name: '手术切口感染事件',
      sourceDept: '外科',
      severity: 'high',
      type: 'adverse_event',
      createdAt: new Date()
    };

    mockConfig = {
      iterations: 1000,
      timeWindows: [3, 6, 12],
      causalGraph: { nodes, edges },
      seedEvent,
      seed: 42
    };

    const nodeImpacts: NodeImpact[] = [
      {
        nodeId: 'dept-1',
        nodeName: '内科',
        nodeType: 'department',
        triggeredCount: 450,
        probability: 0.45,
        avgSeverity: 2.5,
        avgFirstTriggerWeek: 2.3
      },
      {
        nodeId: 'indicator-1',
        nodeName: '院内感染率',
        nodeType: 'indicator',
        triggeredCount: 680,
        probability: 0.68,
        avgSeverity: 3.2,
        avgFirstTriggerWeek: 1.8
      },
      {
        nodeId: 'mgmt-1',
        nodeName: '医务处',
        nodeType: 'management',
        triggeredCount: 520,
        probability: 0.52,
        avgSeverity: 2.8,
        avgFirstTriggerWeek: 3.1
      }
    ];

    const timeline: TimelineEntry[] = [
      {
        week: 1,
        newTriggeredCount: 2,
        cumulativeTriggeredCount: 2,
        highRiskNodes: [{ nodeId: 'indicator-1', probability: 0.85 }]
      },
      {
        week: 2,
        newTriggeredCount: 3,
        cumulativeTriggeredCount: 5,
        highRiskNodes: [{ nodeId: 'mgmt-1', probability: 0.72 }]
      },
      {
        week: 3,
        newTriggeredCount: 2,
        cumulativeTriggeredCount: 7,
        highRiskNodes: []
      }
    ];

    const aggregatedScores: AggregatedScore[] = [
      {
        timeWindow: 3,
        score: 68.5,
        riskLevel: 'high',
        affectedNodes: 7,
        affectedDepts: 3
      },
      {
        timeWindow: 6,
        score: 82.3,
        riskLevel: 'high',
        affectedNodes: 12,
        affectedDepts: 5
      },
      {
        timeWindow: 12,
        score: 91.0,
        riskLevel: 'critical',
        affectedNodes: 18,
        affectedDepts: 8
      }
    ];

    mockResult = {
      eventId: 'event-1',
      eventName: '手术切口感染事件',
      nodeImpacts,
      timeline,
      aggregatedScores,
      config: mockConfig,
      metadata: {
        iterationsRun: 1000,
        durationMs: 156,
        timestamp: new Date()
      }
    };

    reporter = new HtmlReporter(mockConfig, mockResult);
  });

  describe('generateReport', () => {
    it('应生成完整的 HTML 报告', () => {
      const report = reporter.generateReport();

      expect(report).toBeTruthy();
      expect(report).toContain('<!DOCTYPE html>');
      expect(report).toContain('<html lang="zh-CN">');
    });

    it('应包含事件信息', () => {
      const report = reporter.generateReport();

      expect(report).toContain('手术切口感染事件');
      expect(report).toContain('外科');
      expect(report).toContain('high');
    });

    it('应包含因果图 SVG', () => {
      const report = reporter.generateReport();

      expect(report).toContain('<svg');
      expect(report).toContain('因果传导路径图');
    });

    it('应包含科室热力图 SVG', () => {
      const report = reporter.generateReport();

      expect(report).toContain('科室影响热力图');
      expect(report).toContain('科室影响评分排名');
    });

    it('应包含时间线图表', () => {
      const report = reporter.generateReport();

      expect(report).toContain('传导时间线');
      expect(report).toContain('累计触发');
      expect(report).toContain('新增触发');
    });

    it('应包含影响排名表格', () => {
      const report = reporter.generateReport();

      expect(report).toContain('影响排名');
      expect(report).toContain('内科');
      expect(report).toContain('院内感染率');
    });

    it('应包含聚合评分表格', () => {
      const report = reporter.generateReport();

      expect(report).toContain('各时间窗口聚合评分');
      expect(report).toContain('68.5');
      expect(report).toContain('82.3');
    });

    it('应包含节点影响详情', () => {
      const report = reporter.generateReport();

      expect(report).toContain('传导节点详情');
      expect(report).toContain('触发概率');
      expect(report).toContain('触发次数');
    });

    it('应包含内联 CSS 样式', () => {
      const report = reporter.generateReport();

      expect(report).toContain('<style>');
      expect(report).toContain('body {');
      expect(report).toContain('font-family:');
    });

    it('应包含模拟元数据', () => {
      const report = reporter.generateReport();

      expect(report).toContain('1000');
      expect(report).toContain('模拟迭代');
      expect(report).toContain('模拟耗时');
    });
  });

  describe('renderCausalGraphSvg', () => {
    it('应生成 SVG 标签', () => {
      const { graph } = { graph: { getAllNodes: () => [], getAllEdges: () => [] } as any };

      // 手动调用 renderCausalGraphSvg 需要图数据
      const report = reporter.generateReport();
      expect(report).toContain('<svg');
    });
  });

  describe('renderDeptHeatmap', () => {
    it('应生成热力图 SVG', () => {
      const report = reporter.generateReport();
      expect(report).toContain('热力图');
    });
  });

  describe('renderTimelineChart', () => {
    it('应生成时间线 SVG', () => {
      const report = reporter.generateReport();
      expect(report).toContain('时间线');
    });
  });

  describe('renderImpactTable', () => {
    it('应生成排名表格', () => {
      const report = reporter.generateReport();
      expect(report).toContain('<table');
      expect(report).toContain('排名');
    });
  });

  describe('renderAggregatedScores', () => {
    it('应生成聚合评分表格', () => {
      const report = reporter.generateReport();
      expect(report).toContain('时间窗口');
      expect(report).toContain('风险等级');
    });
  });

  describe('节点类型颜色', () => {
    it('应正确区分不同节点类型的颜色', () => {
      const report = reporter.generateReport();

      // 验证颜色在报告中（通过样式或SVG元素）
      expect(report).toContain('#4CAF50'); // department 绿色
      expect(report).toContain('#2196F3'); // indicator 蓝色
      expect(report).toContain('#9C27B0'); // management 紫色
    });
  });

  describe('风险等级颜色', () => {
    it('应正确显示风险等级颜色', () => {
      const report = reporter.generateReport();

      expect(report).toContain('#D32F2F'); // critical 红色
      expect(report).toContain('#F57C00'); // high 橙色
      expect(report).toContain('#FFC107'); // medium 黄色
      expect(report).toContain('#4CAF50'); // low 绿色
    });
  });

  describe('中文标签', () => {
    it('应使用中文标签', () => {
      const report = reporter.generateReport();

      expect(report).toContain('质控事件影响传导分析报告');
      expect(report).toContain('科室');
      expect(report).toContain('指标');
      expect(report).toContain('管理');
    });
  });
});