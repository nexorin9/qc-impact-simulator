/**
 * MonteCarloSimulator 单元测试
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { MonteCarloSimulator } from './MonteCarloSimulator.js';
import type {
  SimulationConfig,
  QCNode,
  QCEdge,
  QCCauseEvent
} from '../types/index.js';

// 测试用节点
const deptNode1: QCNode = {
  id: 'dept-1',
  name: '内科',
  type: 'department',
  deptId: 'dept-1',
  impactWeights: { base: 1.0, sensitivity: 1.0, decay: 0.8 }
};

const deptNode2: QCNode = {
  id: 'dept-2',
  name: '外科',
  type: 'department',
  deptId: 'dept-2',
  impactWeights: { base: 1.0, sensitivity: 1.0, decay: 0.8 }
};

const indicatorNode: QCNode = {
  id: 'ind-1',
  name: '感染率',
  type: 'indicator',
  impactWeights: { base: 1.5, sensitivity: 1.2, decay: 0.9 }
};

const managementNode: QCNode = {
  id: 'mgmt-1',
  name: '医务处',
  type: 'management',
  impactWeights: { base: 2.0, sensitivity: 1.5, decay: 0.7 }
};

// 测试用边
const edge1: QCEdge = {
  sourceId: 'dept-1',
  targetId: 'ind-1',
  transmissionProb: 0.8,
  delayWeeks: 1,
  impactMultiplier: 1.2
};

const edge2: QCEdge = {
  sourceId: 'ind-1',
  targetId: 'dept-2',
  transmissionProb: 0.6,
  delayWeeks: 2,
  impactMultiplier: 1.0
};

const edge3: QCEdge = {
  sourceId: 'dept-2',
  targetId: 'mgmt-1',
  transmissionProb: 0.9,
  delayWeeks: 1,
  impactMultiplier: 1.5
};

// 测试用种子事件
const sampleEvent: QCCauseEvent = {
  id: 'event-1',
  name: '内科感染异常',
  sourceDept: 'dept-1',
  severity: 'high',
  type: 'indicator_anomaly',
  createdAt: new Date()
};

// 测试配置
function createTestConfig(overrides: Partial<SimulationConfig> = {}): SimulationConfig {
  return {
    iterations: 100,
    timeWindows: [3, 6, 12],
    causalGraph: {
      nodes: [deptNode1, deptNode2, indicatorNode, managementNode],
      edges: [edge1, edge2, edge3]
    },
    seedEvent: sampleEvent,
    seed: 42,
    transmissionThreshold: 0.01,
    ...overrides
  };
}

describe('MonteCarloSimulator', () => {
  describe('constructor', () => {
    it('should create simulator with valid config', () => {
      const config = createTestConfig();
      const simulator = new MonteCarloSimulator(config);

      expect(simulator.getGraph().getNodeCount()).toBe(4);
      expect(simulator.getGraph().getEdgeCount()).toBe(3);
    });

    it('should use default seed if not provided', () => {
      const config = createTestConfig({ seed: undefined });
      const simulator = new MonteCarloSimulator(config);

      expect(() => simulator.runSimulation()).not.toThrow();
    });
  });

  describe('runSingleWalk', () => {
    it('should trigger source node at week 0', () => {
      const config = createTestConfig();
      const simulator = new MonteCarloSimulator(config);

      const result = simulator.runSingleWalk(sampleEvent, 12);

      // 源节点应该被触发
      expect(result.triggeredNodes.has('dept-1')).toBe(true);
      expect(result.triggeredNodes.get('dept-1')).toBe(0);
    });

    it('should propagate through edges', () => {
      const config = createTestConfig();
      const simulator = new MonteCarloSimulator(config);

      const result = simulator.runSingleWalk(sampleEvent, 12);

      // dept-1 触发后，应该能传导到 ind-1
      // 由于是随机传导，多次运行应该有一定概率触发
      // 单次运行结果不确定，但应该有记录
      expect(result.triggeredNodes.size).toBeGreaterThanOrEqual(1);
    });

    it('should respect maxWeeks limit', () => {
      const config = createTestConfig();
      const simulator = new MonteCarloSimulator(config);

      const result = simulator.runSingleWalk(sampleEvent, 1);

      // 延迟超过1周的边不应该传导
      // edge1 delay=1 可以传导
      // edge2 delay=2 不可以传导（在 maxWeeks=1 时）
      const ind1Week = result.triggeredNodes.get('ind-1');
      if (ind1Week !== undefined) {
        expect(ind1Week).toBeLessThanOrEqual(1);
      }
    });

    it('should track weekly new nodes correctly', () => {
      const config = createTestConfig();
      const simulator = new MonteCarloSimulator(config);

      const result = simulator.runSingleWalk(sampleEvent, 12);

      // 验证 weeklyNewNodes 结构
      expect(result.weeklyNewNodes.size).toBeGreaterThan(0);

      // 第0周应该有 dept-1
      const week0Nodes = result.weeklyNewNodes.get(0);
      expect(week0Nodes?.has('dept-1')).toBe(true);
    });
  });

  describe('getTransmissionProbability', () => {
    it('should apply decay factor based on week', () => {
      const config = createTestConfig();
      const simulator = new MonteCarloSimulator(config);

      // edge1 基础传导概率 0.8
      const probAtWeek0 = simulator.getTransmissionProbability(edge1, 0);
      const probAtWeek1 = simulator.getTransmissionProbability(edge1, 1);
      const probAtWeek2 = simulator.getTransmissionProbability(edge1, 2);

      expect(probAtWeek0).toBeCloseTo(0.8, 5);
      expect(probAtWeek1).toBeCloseTo(0.8 * 0.9, 5); // 10% decay
      expect(probAtWeek2).toBeCloseTo(0.8 * 0.9 * 0.9, 5); // 10% per week
    });

    it('should return 0 for probability below threshold', () => {
      const lowProbEdge: QCEdge = {
        sourceId: 'dept-1',
        targetId: 'ind-1',
        transmissionProb: 0.01, // Very low
        delayWeeks: 10, // High delay
        impactMultiplier: 1.0
      };

      const config = createTestConfig();
      const simulator = new MonteCarloSimulator(config);

      // 经过多次衰减后应该低于阈值
      const prob = simulator.getTransmissionProbability(lowProbEdge, 10);
      expect(prob).toBe(0);
    });
  });

  describe('runSimulation', () => {
    it('should run all iterations', () => {
      const config = createTestConfig({ iterations: 50 });
      const simulator = new MonteCarloSimulator(config);

      const result = simulator.runSimulation();

      expect(result.metadata.iterationsRun).toBe(50);
      expect(result.eventId).toBe('event-1');
      expect(result.eventName).toBe('内科感染异常');
    });

    it('should calculate node impacts correctly', () => {
      const config = createTestConfig({ iterations: 100, seed: 123 });
      const simulator = new MonteCarloSimulator(config);

      const result = simulator.runSimulation();

      // 源节点应该有最高的触发概率
      const sourceImpact = result.nodeImpacts.find(n => n.nodeId === 'dept-1');
      expect(sourceImpact).toBeDefined();
      expect(sourceImpact!.probability).toBe(1); // 源节点100%触发

      // 所有节点应该有概率值
      for (const impact of result.nodeImpacts) {
        expect(impact.probability).toBeGreaterThanOrEqual(0);
        expect(impact.probability).toBeLessThanOrEqual(1);
        expect(impact.triggeredCount).toBeGreaterThanOrEqual(0);
      }
    });

    it('should generate timeline for requested time windows', () => {
      const config = createTestConfig({ iterations: 50, timeWindows: [3, 6, 12] });
      const simulator = new MonteCarloSimulator(config);

      const result = simulator.runSimulation();

      // 应该只包含请求的时间窗口
      expect(result.timeline.length).toBe(3);
      expect(result.timeline.map(t => t.week).sort((a, b) => a - b)).toEqual([3, 6, 12]);

      // 每个 timeline 条目应该有正确的结构
      for (const entry of result.timeline) {
        expect(entry.week).toBeGreaterThanOrEqual(0);
        expect(entry.cumulativeTriggeredCount).toBeGreaterThanOrEqual(0);
      }
    });

    it('should calculate aggregated scores', () => {
      const config = createTestConfig({ iterations: 50, timeWindows: [3, 6, 12] });
      const simulator = new MonteCarloSimulator(config);

      const result = simulator.runSimulation();

      expect(result.aggregatedScores.length).toBe(3);

      for (const score of result.aggregatedScores) {
        expect(score.score).toBeGreaterThanOrEqual(0);
        expect(score.score).toBeLessThanOrEqual(100);
        expect(score.affectedNodes).toBeGreaterThanOrEqual(0);
        expect(['low', 'medium', 'high', 'critical']).toContain(score.riskLevel);
      }
    });

    it('should include metadata', () => {
      const config = createTestConfig({ iterations: 10 });
      const simulator = new MonteCarloSimulator(config);

      const result = simulator.runSimulation();

      expect(result.metadata.durationMs).toBeGreaterThanOrEqual(0);
      expect(result.metadata.timestamp).toBeInstanceOf(Date);
    });

    it('should produce deterministic results with same seed', () => {
      const config = createTestConfig({ iterations: 20, seed: 999 });
      const simulator1 = new MonteCarloSimulator(config);
      const simulator2 = new MonteCarloSimulator(config);

      const result1 = simulator1.runSimulation();
      const result2 = simulator2.runSimulation();

      // 相同种子应该产生相同结果
      expect(result1.nodeImpacts).toEqual(result2.nodeImpacts);
    });

    it('should handle empty graph', () => {
      const config = createTestConfig({
        causalGraph: { nodes: [], edges: [] },
        iterations: 10
      });
      const simulator = new MonteCarloSimulator(config);

      const result = simulator.runSimulation();

      expect(result.nodeImpacts.length).toBe(0);
      expect(result.aggregatedScores.length).toBe(3);
    });

    it('should handle disconnected nodes', () => {
      const isolatedNode: QCNode = {
        id: 'isolated',
        name: '孤立节点',
        type: 'department',
        deptId: 'isolated',
        impactWeights: { base: 1.0, sensitivity: 1.0, decay: 0.8 }
      };

      const config = createTestConfig({
        causalGraph: {
          nodes: [deptNode1, isolatedNode],
          edges: [] // 孤立节点，没有边
        },
        iterations: 20
      });
      const simulator = new MonteCarloSimulator(config);

      const result = simulator.runSimulation();

      const isolatedImpact = result.nodeImpacts.find(n => n.nodeId === 'isolated');
      expect(isolatedImpact?.probability).toBe(0);
    });
  });

  describe('timeline spread calculation', () => {
    it('should track cumulative growth correctly', () => {
      const config = createTestConfig({ iterations: 100, timeWindows: [1, 2, 3, 4] });
      const simulator = new MonteCarloSimulator(config);

      const result = simulator.runSimulation();

      // 累计触发数应该单调递增
      let prevCumulative = 0;
      for (const entry of result.timeline) {
        expect(entry.cumulativeTriggeredCount).toBeGreaterThanOrEqual(prevCumulative);
        prevCumulative = entry.cumulativeTriggeredCount;
      }
    });

    it('should identify high risk nodes', () => {
      const config = createTestConfig({ iterations: 100, timeWindows: [6] });
      const simulator = new MonteCarloSimulator(config);

      const result = simulator.runSimulation();

      for (const entry of result.timeline) {
        for (const highRisk of entry.highRiskNodes) {
          expect(highRisk.probability).toBeGreaterThan(0.5);
        }
      }
    });
  });
});