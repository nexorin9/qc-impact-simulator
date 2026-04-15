/**
 * CausalGraph 单元测试
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { CausalGraph } from './CausalGraph.js';
import type { QCNode, QCEdge } from '../types/index.js';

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
  transmissionProb: 0.6,
  delayWeeks: 2,
  impactMultiplier: 1.2
};

const edge2: QCEdge = {
  sourceId: 'ind-1',
  targetId: 'dept-2',
  transmissionProb: 0.4,
  delayWeeks: 3,
  impactMultiplier: 1.0
};

const edge3: QCEdge = {
  sourceId: 'dept-2',
  targetId: 'mgmt-1',
  transmissionProb: 0.8,
  delayWeeks: 1,
  impactMultiplier: 1.5
};

describe('CausalGraph', () => {
  let graph: CausalGraph;

  beforeEach(() => {
    graph = new CausalGraph();
  });

  describe('addNode / removeNode', () => {
    it('should add a node successfully', () => {
      graph.addNode(deptNode1);
      expect(graph.getNodeCount()).toBe(1);
      expect(graph.getNode('dept-1')).toEqual(deptNode1);
    });

    it('should throw error when adding duplicate node', () => {
      graph.addNode(deptNode1);
      expect(() => graph.addNode(deptNode1)).toThrow('节点 dept-1 已存在');
    });

    it('should remove a node and its associated edges', () => {
      graph.addNode(deptNode1);
      graph.addNode(indicatorNode);
      graph.addEdge(edge1); // dept-1 -> ind-1

      graph.removeNode('dept-1');

      expect(graph.getNodeCount()).toBe(1);
      expect(graph.hasNode('dept-1')).toBe(false);
      expect(graph.hasEdge('dept-1', 'ind-1')).toBe(false);
    });

    it('should throw error when removing non-existent node', () => {
      expect(() => graph.removeNode('non-existent')).toThrow('节点 non-existent 不存在');
    });
  });

  describe('addEdge / removeEdge', () => {
    beforeEach(() => {
      graph.addNode(deptNode1);
      graph.addNode(deptNode2);
      graph.addNode(indicatorNode);
      graph.addNode(managementNode);
    });

    it('should add an edge successfully', () => {
      graph.addEdge(edge1);
      expect(graph.getEdgeCount()).toBe(1);
      expect(graph.hasEdge('dept-1', 'ind-1')).toBe(true);
    });

    it('should throw error when adding edge with non-existent source', () => {
      const badEdge = { ...edge1, sourceId: 'non-existent' };
      expect(() => graph.addEdge(badEdge)).toThrow('源节点 non-existent 不存在');
    });

    it('should throw error when adding edge with non-existent target', () => {
      const badEdge = { ...edge1, targetId: 'non-existent' };
      expect(() => graph.addEdge(badEdge)).toThrow('目标节点 non-existent 不存在');
    });

    it('should throw error when adding edge with invalid transmission probability', () => {
      const badEdge = { ...edge1, transmissionProb: 1.5 };
      expect(() => graph.addEdge(badEdge)).toThrow('传导概率必须在 0-1 之间');
    });

    it('should throw error when adding duplicate edge', () => {
      graph.addEdge(edge1);
      expect(() => graph.addEdge(edge1)).toThrow('边 dept-1->ind-1 已存在');
    });

    it('should remove an edge successfully', () => {
      graph.addEdge(edge1);
      graph.removeEdge('dept-1', 'ind-1');
      expect(graph.getEdgeCount()).toBe(0);
      expect(graph.hasEdge('dept-1', 'ind-1')).toBe(false);
    });

    it('should throw error when removing non-existent edge', () => {
      expect(() => graph.removeEdge('dept-1', 'ind-1')).toThrow('边 dept-1->ind-1 不存在');
    });
  });

  describe('getNeighbors', () => {
    beforeEach(() => {
      graph.addNode(deptNode1);
      graph.addNode(deptNode2);
      graph.addNode(indicatorNode);
      graph.addNode(managementNode);
      graph.addEdge(edge1); // dept-1 -> ind-1
      graph.addEdge(edge2); // ind-1 -> dept-2
      graph.addEdge(edge3); // dept-2 -> mgmt-1
    });

    it('should get neighbors via outgoing edges', () => {
      const neighbors = graph.getNeighbors('dept-1');
      expect(neighbors.length).toBe(1);
      expect(neighbors[0].id).toBe('ind-1');
    });

    it('should get neighbors via incoming edges', () => {
      const neighbors = graph.getNeighbors('ind-1');
      expect(neighbors.length).toBe(2); // dept-1 (out) + dept-2 (in)
      const neighborIds = neighbors.map(n => n.id);
      expect(neighborIds).toContain('dept-1');
      expect(neighborIds).toContain('dept-2');
    });

    it('should throw error for non-existent node', () => {
      expect(() => graph.getNeighbors('non-existent')).toThrow('节点 non-existent 不存在');
    });
  });

  describe('getInEdges / getOutEdges', () => {
    beforeEach(() => {
      graph.addNode(deptNode1);
      graph.addNode(deptNode2);
      graph.addNode(indicatorNode);
      graph.addEdge(edge1); // dept-1 -> ind-1
      graph.addEdge(edge2); // ind-1 -> dept-2
    });

    it('should get incoming edges', () => {
      const inEdges = graph.getInEdges('ind-1');
      expect(inEdges.length).toBe(1);
      expect(inEdges[0].sourceId).toBe('dept-1');
    });

    it('should get outgoing edges', () => {
      const outEdges = graph.getOutEdges('dept-1');
      expect(outEdges.length).toBe(1);
      expect(outEdges[0].targetId).toBe('ind-1');
    });

    it('should return empty array for node with no in/out edges', () => {
      // dept-2 has an in-edge from ind-1 (edge2), so test with a different node
      // First add managementNode which has no edges at all
      graph.addNode(managementNode);
      const inEdges = graph.getInEdges('mgmt-1');
      expect(inEdges.length).toBe(0);

      const outEdges = graph.getOutEdges('mgmt-1');
      expect(outEdges.length).toBe(0);
    });
  });

  describe('toAdjacencyList', () => {
    beforeEach(() => {
      graph.addNode(deptNode1);
      graph.addNode(indicatorNode);
      graph.addEdge(edge1);
    });

    it('should export adjacency list correctly', () => {
      const adjList = graph.toAdjacencyList();
      expect(adjList.size).toBe(2);

      const dept1Adj = adjList.get('dept-1');
      expect(dept1Adj?.outEdges.length).toBe(1);
      expect(dept1Adj?.inEdges.length).toBe(0);

      const ind1Adj = adjList.get('ind-1');
      expect(ind1Adj?.outEdges.length).toBe(0);
      expect(ind1Adj?.inEdges.length).toBe(1);
    });
  });

  describe('validate', () => {
    it('should find isolated nodes', () => {
      graph.addNode(deptNode1);
      graph.addNode(indicatorNode);
      // 不添加任何边

      const result = graph.validate();
      expect(result.valid).toBe(true);
      expect(result.warnings.length).toBe(2); // 两个孤立节点
    });

    it('should detect missing node references', () => {
      // 由于 addEdge 会在添加时验证节点存在性，
      // 这个测试无法通过 fromData 触发（会直接抛错）
      // 但 validate() 仍保留此检查作为防御性编程
      // 我们通过手动操作内部状态来模拟边缘情况
      graph.addNode(deptNode1);
      graph.addNode(indicatorNode);
      // 直接向 edges map 添加一条引用不存在节点的边
      // @ts-ignore - 故意绕过 addEdge 的验证来测试 validate
      graph.edges.set('non-existent->ind-1', {
        sourceId: 'non-existent',
        targetId: 'ind-1',
        transmissionProb: 0.5,
        delayWeeks: 1,
        impactMultiplier: 1.0
      });

      const result = graph.validate();
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('non-existent'))).toBe(true);
    });
  });

  describe('fromData / toData', () => {
    it('should serialize and deserialize correctly', () => {
      graph.addNode(deptNode1);
      graph.addNode(indicatorNode);
      graph.addEdge(edge1);

      const data = graph.toData();
      expect(data.nodes.length).toBe(2);
      expect(data.edges.length).toBe(1);

      const newGraph = CausalGraph.fromData(data);
      expect(newGraph.getNodeCount()).toBe(2);
      expect(newGraph.getEdgeCount()).toBe(1);
      expect(newGraph.hasEdge('dept-1', 'ind-1')).toBe(true);
    });
  });

  describe('getAllNodes / getAllEdges', () => {
    beforeEach(() => {
      graph.addNode(deptNode1);
      graph.addNode(deptNode2);
      graph.addNode(indicatorNode);
      graph.addEdge(edge1);
    });

    it('should return all nodes', () => {
      const nodes = graph.getAllNodes();
      expect(nodes.length).toBe(3);
    });

    it('should return all edges', () => {
      const edges = graph.getAllEdges();
      expect(edges.length).toBe(1);
    });
  });
});