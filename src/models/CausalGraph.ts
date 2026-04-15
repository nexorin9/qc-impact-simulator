/**
 * 因果图数据模型
 * 管理质控事件传导网络的节点和边
 */

import type { QCNode, QCEdge, AdjacencyList, AdjacencyListMap, ValidationResult } from '../types/index.js';

export class CausalGraph {
  private nodes: Map<string, QCNode> = new Map();
  private edges: Map<string, QCEdge> = new Map();
  // 邻接表：nodeId -> { outEdges, inEdges }
  private adjacencyList: Map<string, AdjacencyList> = new Map();

  /**
   * 添加节点到图中
   */
  addNode(node: QCNode): void {
    if (this.nodes.has(node.id)) {
      throw new Error(`节点 ${node.id} 已存在`);
    }
    this.nodes.set(node.id, node);
    // 初始化邻接表条目
    if (!this.adjacencyList.has(node.id)) {
      this.adjacencyList.set(node.id, { outEdges: [], inEdges: [] });
    }
  }

  /**
   * 从图中移除节点及其所有相关边
   */
  removeNode(nodeId: string): void {
    if (!this.nodes.has(nodeId)) {
      throw new Error(`节点 ${nodeId} 不存在`);
    }

    // 移除所有与该节点相关的边
    const adj = this.adjacencyList.get(nodeId);
    if (adj) {
      // 移除所有出边
      for (const edge of adj.outEdges) {
        this.edges.delete(`${edge.sourceId}->${edge.targetId}`);
        // 从目标节点的入边列表中移除
        const targetAdj = this.adjacencyList.get(edge.targetId);
        if (targetAdj) {
          targetAdj.inEdges = targetAdj.inEdges.filter(e => e.sourceId !== nodeId);
        }
      }
      // 移除所有入边
      for (const edge of adj.inEdges) {
        this.edges.delete(`${edge.sourceId}->${edge.targetId}`);
        // 从源节点的出边列表中移除
        const sourceAdj = this.adjacencyList.get(edge.sourceId);
        if (sourceAdj) {
          sourceAdj.outEdges = sourceAdj.outEdges.filter(e => e.targetId !== nodeId);
        }
      }
    }

    this.nodes.delete(nodeId);
    this.adjacencyList.delete(nodeId);
  }

  /**
   * 添加边到图中
   */
  addEdge(edge: QCEdge): void {
    const edgeKey = `${edge.sourceId}->${edge.targetId}`;

    // 验证节点存在
    if (!this.nodes.has(edge.sourceId)) {
      throw new Error(`源节点 ${edge.sourceId} 不存在`);
    }
    if (!this.nodes.has(edge.targetId)) {
      throw new Error(`目标节点 ${edge.targetId} 不存在`);
    }

    // 检查边是否已存在
    if (this.edges.has(edgeKey)) {
      throw new Error(`边 ${edgeKey} 已存在`);
    }

    // 验证传导概率
    if (edge.transmissionProb < 0 || edge.transmissionProb > 1) {
      throw new Error(`传导概率必须在 0-1 之间，当前值: ${edge.transmissionProb}`);
    }

    this.edges.set(edgeKey, edge);

    // 更新邻接表
    if (!this.adjacencyList.has(edge.sourceId)) {
      this.adjacencyList.set(edge.sourceId, { outEdges: [], inEdges: [] });
    }
    if (!this.adjacencyList.has(edge.targetId)) {
      this.adjacencyList.set(edge.targetId, { outEdges: [], inEdges: [] });
    }

    this.adjacencyList.get(edge.sourceId)!.outEdges.push(edge);
    this.adjacencyList.get(edge.targetId)!.inEdges.push(edge);
  }

  /**
   * 从图中移除边
   */
  removeEdge(sourceId: string, targetId: string): void {
    const edgeKey = `${sourceId}->${targetId}`;

    if (!this.edges.has(edgeKey)) {
      throw new Error(`边 ${edgeKey} 不存在`);
    }

    const edge = this.edges.get(edgeKey)!;
    this.edges.delete(edgeKey);

    // 从邻接表中移除
    const sourceAdj = this.adjacencyList.get(sourceId);
    if (sourceAdj) {
      sourceAdj.outEdges = sourceAdj.outEdges.filter(e => !(e.sourceId === sourceId && e.targetId === targetId));
    }

    const targetAdj = this.adjacencyList.get(targetId);
    if (targetAdj) {
      targetAdj.inEdges = targetAdj.inEdges.filter(e => !(e.sourceId === sourceId && e.targetId === targetId));
    }
  }

  /**
   * 获取指定节点
   */
  getNode(nodeId: string): QCNode | undefined {
    return this.nodes.get(nodeId);
  }

  /**
   * 获取所有节点
   */
  getAllNodes(): QCNode[] {
    return Array.from(this.nodes.values());
  }

  /**
   * 获取所有边
   */
  getAllEdges(): QCEdge[] {
    return Array.from(this.edges.values());
  }

  /**
   * 获取节点的邻居节点（通过出边和入边相连的节点）
   */
  getNeighbors(nodeId: string): QCNode[] {
    if (!this.nodes.has(nodeId)) {
      throw new Error(`节点 ${nodeId} 不存在`);
    }

    const neighbors: QCNode[] = [];
    const adj = this.adjacencyList.get(nodeId);

    if (!adj) {
      return neighbors;
    }

    // 通过出边连接的邻居（目标节点）
    for (const edge of adj.outEdges) {
      const node = this.nodes.get(edge.targetId);
      if (node) {
        neighbors.push(node);
      }
    }

    // 通过入边连接的邻居（源节点）
    for (const edge of adj.inEdges) {
      const node = this.nodes.get(edge.sourceId);
      if (node) {
        neighbors.push(node);
      }
    }

    return neighbors;
  }

  /**
   * 获取节点的入边
   */
  getInEdges(nodeId: string): QCEdge[] {
    if (!this.nodes.has(nodeId)) {
      throw new Error(`节点 ${nodeId} 不存在`);
    }
    const adj = this.adjacencyList.get(nodeId);
    return adj ? adj.inEdges : [];
  }

  /**
   * 获取节点的出边
   */
  getOutEdges(nodeId: string): QCEdge[] {
    if (!this.nodes.has(nodeId)) {
      throw new Error(`节点 ${nodeId} 不存在`);
    }
    const adj = this.adjacencyList.get(nodeId);
    return adj ? adj.outEdges : [];
  }

  /**
   * 导出邻接表
   */
  toAdjacencyList(): AdjacencyListMap {
    return new Map(this.adjacencyList);
  }

  /**
   * 获取图中节点数量
   */
  getNodeCount(): number {
    return this.nodes.size;
  }

  /**
   * 获取图中边数量
   */
  getEdgeCount(): number {
    return this.edges.size;
  }

  /**
   * 检查节点是否存在
   */
  hasNode(nodeId: string): boolean {
    return this.nodes.has(nodeId);
  }

  /**
   * 检查边是否存在
   */
  hasEdge(sourceId: string, targetId: string): boolean {
    return this.edges.has(`${sourceId}->${targetId}`);
  }

  /**
   * 验证图的完整性
   */
  validate(): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // 检查孤立节点
    for (const [nodeId, adj] of this.adjacencyList) {
      if (adj.inEdges.length === 0 && adj.outEdges.length === 0) {
        warnings.push(`节点 ${nodeId} 是孤立节点，没有任何连接`);
      }
    }

    // 检查边的节点是否存在
    for (const edge of this.edges.values()) {
      if (!this.nodes.has(edge.sourceId)) {
        errors.push(`边的源节点 ${edge.sourceId} 不存在`);
      }
      if (!this.nodes.has(edge.targetId)) {
        errors.push(`边的目标节点 ${edge.targetId} 不存在`);
      }
    }

    // 检查自环
    for (const edge of this.edges.values()) {
      if (edge.sourceId === edge.targetId) {
        warnings.push(`边 ${edge.sourceId}->${edge.targetId} 是自环`);
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * 从数据对象构建图（用于加载已有数据）
   */
  static fromData(data: { nodes: QCNode[]; edges: QCEdge[] }): CausalGraph {
    const graph = new CausalGraph();

    for (const node of data.nodes) {
      graph.addNode(node);
    }

    for (const edge of data.edges) {
      graph.addEdge(edge);
    }

    return graph;
  }

  /**
   * 导出为数据对象（用于保存）
   */
  toData(): { nodes: QCNode[]; edges: QCEdge[] } {
    return {
      nodes: this.getAllNodes(),
      edges: this.getAllEdges()
    };
  }
}