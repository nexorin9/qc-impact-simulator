/**
 * DataLoader 单元测试
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { writeFileSync, unlinkSync, mkdirSync, existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { DataLoader } from './DataLoader.js';
import { CausalGraph } from '../models/CausalGraph.js';
import type { SimulationResult, QCNode, QCEdge } from '../types/index.js';

describe('DataLoader', () => {
  const testDataDir = join(__dirname, '..', '..', 'data', 'test-loader');

  beforeEach(() => {
    // 确保测试数据目录存在
    if (!existsSync(testDataDir)) {
      mkdirSync(testDataDir, { recursive: true });
    }
  });

  afterEach(() => {
    // 清理测试文件
    const testFiles = [
      'test-graph.json',
      'test-events.json',
      'test-results.csv',
      'test-results.json'
    ];
    for (const file of testFiles) {
      const filePath = join(testDataDir, file);
      if (existsSync(filePath)) {
        try {
          unlinkSync(filePath);
        } catch {
          // ignore
        }
      }
    }
  });

  describe('loadCausalGraphFromJson', () => {
    it('应该正确加载有效的因果图 JSON', () => {
      const graphData = {
        nodes: [
          { id: 'dept-1', name: '内科', type: 'department', impactWeights: { base: 0.5, sensitivity: 0.8, decay: 0.3 } },
          { id: 'dept-2', name: '外科', type: 'department', impactWeights: { base: 0.5, sensitivity: 0.8, decay: 0.3 } }
        ],
        edges: [
          { sourceId: 'dept-1', targetId: 'dept-2', transmissionProb: 0.5, delayWeeks: 2, impactMultiplier: 1.0 }
        ]
      };

      const filePath = join(testDataDir, 'test-graph.json');
      writeFileSync(filePath, JSON.stringify(graphData));

      const graph = DataLoader.loadCausalGraphFromJson(filePath);

      expect(graph.getNodeCount()).toBe(2);
      expect(graph.getEdgeCount()).toBe(1);
      expect(graph.hasNode('dept-1')).toBe(true);
      expect(graph.hasNode('dept-2')).toBe(true);
      expect(graph.hasEdge('dept-1', 'dept-2')).toBe(true);
    });

    it('应该抛出错误当文件不存在', () => {
      expect(() => {
        DataLoader.loadCausalGraphFromJson(join(testDataDir, 'non-existent.json'));
      }).toThrow('文件不存在');
    });

    it('应该抛出错误当 JSON 缺少 nodes', () => {
      const graphData = { edges: [] };
      const filePath = join(testDataDir, 'test-graph.json');
      writeFileSync(filePath, JSON.stringify(graphData));

      expect(() => {
        DataLoader.loadCausalGraphFromJson(filePath);
      }).toThrow('缺少 nodes 数组');
    });

    it('应该抛出错误当节点数据不完整', () => {
      const graphData = {
        nodes: [
          { id: 'dept-1', name: '内科' } // 缺少 type
        ],
        edges: []
      };
      const filePath = join(testDataDir, 'test-graph.json');
      writeFileSync(filePath, JSON.stringify(graphData));

      expect(() => {
        DataLoader.loadCausalGraphFromJson(filePath);
      }).toThrow('节点数据不完整');
    });

    it('应该抛出错误当边数据中引用不存在的节点', () => {
      const graphData = {
        nodes: [
          { id: 'dept-1', name: '内科', type: 'department', impactWeights: { base: 0.5, sensitivity: 0.8, decay: 0.3 } }
        ],
        edges: [
          { sourceId: 'dept-1', targetId: 'non-existent', transmissionProb: 0.5, delayWeeks: 2, impactMultiplier: 1.0 }
        ]
      };
      const filePath = join(testDataDir, 'test-graph.json');
      writeFileSync(filePath, JSON.stringify(graphData));

      expect(() => {
        DataLoader.loadCausalGraphFromJson(filePath);
      }).toThrow('目标节点 non-existent 不存在');
    });
  });

  describe('loadEventsFromJson', () => {
    it('应该正确加载事件列表', () => {
      const eventsData = {
        events: [
          {
            id: 'event-1',
            name: '感染率超标',
            sourceDept: '内科',
            severity: 'high',
            type: 'indicator_anomaly',
            createdAt: '2024-01-15T10:00:00.000Z'
          },
          {
            id: 'event-2',
            name: '药品库存不足',
            sourceDept: '药房',
            severity: 'medium',
            type: 'defect_record',
            createdAt: '2024-01-16T14:30:00.000Z'
          }
        ]
      };

      const filePath = join(testDataDir, 'test-events.json');
      writeFileSync(filePath, JSON.stringify(eventsData));

      const events = DataLoader.loadEventsFromJson(filePath);

      expect(events).toHaveLength(2);
      expect(events[0].id).toBe('event-1');
      expect(events[0].createdAt).toBeInstanceOf(Date);
      expect(events[1].id).toBe('event-2');
    });

    it('应该抛出错误当 JSON 缺少 events 数组', () => {
      const eventsData = {};
      const filePath = join(testDataDir, 'test-events.json');
      writeFileSync(filePath, JSON.stringify(eventsData));

      expect(() => {
        DataLoader.loadEventsFromJson(filePath);
      }).toThrow('缺少 events 数组');
    });

    it('应该抛出错误当事件数据不完整', () => {
      const eventsData = {
        events: [
          { id: 'event-1', name: '测试事件' } // 缺少必填字段
        ]
      };
      const filePath = join(testDataDir, 'test-events.json');
      writeFileSync(filePath, JSON.stringify(eventsData));

      expect(() => {
        DataLoader.loadEventsFromJson(filePath);
      }).toThrow('事件数据不完整');
    });

    it('应该抛出错误当严重程度无效', () => {
      const eventsData = {
        events: [
          {
            id: 'event-1',
            name: '测试事件',
            sourceDept: '内科',
            severity: 'invalid',
            type: 'indicator_anomaly',
            createdAt: '2024-01-15T10:00:00.000Z'
          }
        ]
      };
      const filePath = join(testDataDir, 'test-events.json');
      writeFileSync(filePath, JSON.stringify(eventsData));

      expect(() => {
        DataLoader.loadEventsFromJson(filePath);
      }).toThrow('严重程度无效');
    });
  });

  describe('exportResultsToCsv', () => {
    it('应该正确导出模拟结果到 CSV', () => {
      const mockResult: SimulationResult = {
        eventId: 'event-1',
        eventName: '测试事件',
        nodeImpacts: [
          {
            nodeId: 'dept-1',
            nodeName: '内科',
            nodeType: 'department',
            triggeredCount: 80,
            probability: 0.8,
            avgSeverity: 2.5,
            avgFirstTriggerWeek: 2.3
          },
          {
            nodeId: 'dept-2',
            nodeName: '外科',
            nodeType: 'department',
            triggeredCount: 50,
            probability: 0.5,
            avgSeverity: 2.0,
            avgFirstTriggerWeek: 3.1
          }
        ],
        timeline: [
          { week: 1, newTriggeredCount: 5, cumulativeTriggeredCount: 5, highRiskNodes: [] },
          { week: 2, newTriggeredCount: 3, cumulativeTriggeredCount: 8, highRiskNodes: [] }
        ],
        aggregatedScores: [
          { timeWindow: 3, score: 75.5, riskLevel: 'high', affectedNodes: 8, affectedDepts: 3 },
          { timeWindow: 6, score: 82.0, riskLevel: 'high', affectedNodes: 12, affectedDepts: 4 }
        ],
        config: {
          iterations: 100,
          timeWindows: [3, 6],
          causalGraph: { nodes: [], edges: [] },
          seedEvent: {} as any
        },
        metadata: {
          iterationsRun: 100,
          durationMs: 150,
          timestamp: new Date('2024-01-15T10:00:00.000Z')
        }
      };

      const filePath = join(testDataDir, 'test-results.csv');
      DataLoader.exportResultsToCsv(mockResult, filePath);

      // 验证文件存在
      expect(existsSync(filePath)).toBe(true);

      // 验证文件内容包含关键信息
      const content = readFileSync(filePath, 'utf-8');
      expect(content).toContain('事件ID');
      expect(content).toContain('event-1');
      expect(content).toContain('内科');
      expect(content).toContain('80.00%');
    });
  });

  describe('exportResultsToJson', () => {
    it('应该正确导出模拟结果到 JSON', () => {
      const mockResult: SimulationResult = {
        eventId: 'event-1',
        eventName: '测试事件',
        nodeImpacts: [
          {
            nodeId: 'dept-1',
            nodeName: '内科',
            nodeType: 'department',
            triggeredCount: 80,
            probability: 0.8,
            avgSeverity: 2.5,
            avgFirstTriggerWeek: 2.3
          }
        ],
        timeline: [
          { week: 1, newTriggeredCount: 5, cumulativeTriggeredCount: 5, highRiskNodes: [] }
        ],
        aggregatedScores: [
          { timeWindow: 3, score: 75.5, riskLevel: 'high', affectedNodes: 8, affectedDepts: 3 }
        ],
        config: {
          iterations: 100,
          timeWindows: [3],
          causalGraph: { nodes: [], edges: [] },
          seedEvent: {} as any
        },
        metadata: {
          iterationsRun: 100,
          durationMs: 150,
          timestamp: new Date('2024-01-15T10:00:00.000Z')
        }
      };

      const filePath = join(testDataDir, 'test-results.json');
      DataLoader.exportResultsToJson(mockResult, filePath);

      expect(existsSync(filePath)).toBe(true);

      const content = JSON.parse(readFileSync(filePath, 'utf-8'));
      expect(content.eventId).toBe('event-1');
      expect(content.metadata.timestamp).toBe('2024-01-15T10:00:00.000Z');
    });
  });

  describe('validateGraphIntegrity', () => {
    it('应该返回 valid=true 对于有效图', () => {
      const graph = new CausalGraph();
      graph.addNode({ id: 'dept-1', name: '内科', type: 'department', impactWeights: { base: 0.5, sensitivity: 0.8, decay: 0.3 } });
      graph.addNode({ id: 'dept-2', name: '外科', type: 'department', impactWeights: { base: 0.5, sensitivity: 0.8, decay: 0.3 } });
      graph.addEdge({ sourceId: 'dept-1', targetId: 'dept-2', transmissionProb: 0.5, delayWeeks: 2, impactMultiplier: 1.0 });

      const result = DataLoader.validateGraphIntegrity(graph);

      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('应该检测孤立节点', () => {
      const graph = new CausalGraph();
      graph.addNode({ id: 'dept-1', name: '内科', type: 'department', impactWeights: { base: 0.5, sensitivity: 0.8, decay: 0.3 } });
      graph.addNode({ id: 'dept-2', name: '外科', type: 'department', impactWeights: { base: 0.5, sensitivity: 0.8, decay: 0.3 } });
      // 不添加边

      const result = DataLoader.validateGraphIntegrity(graph);

      expect(result.valid).toBe(true); // 孤立节点只是警告，不是错误
      expect(result.warnings.length).toBeGreaterThan(0);
    });

    it('应该检测空图', () => {
      const graph = new CausalGraph();

      const result = DataLoader.validateGraphIntegrity(graph);

      expect(result.valid).toBe(false);
      expect(result.errors).toContain('图中没有任何节点');
    });

    it('应该检测自环并发出警告', () => {
      const graph = new CausalGraph();
      graph.addNode({ id: 'dept-1', name: '内科', type: 'department', impactWeights: { base: 0.5, sensitivity: 0.8, decay: 0.3 } });
      // 自环：节点指向自己
      graph.addEdge({ sourceId: 'dept-1', targetId: 'dept-1', transmissionProb: 0.5, delayWeeks: 2, impactMultiplier: 1.0 });

      const result = DataLoader.validateGraphIntegrity(graph);

      // 自环是警告，不是错误
      expect(result.valid).toBe(true);
      expect(result.warnings.some(w => w.includes('自环'))).toBe(true);
    });
  });
});
