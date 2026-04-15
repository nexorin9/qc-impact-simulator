/**
 * HTML 可视化报告生成器
 * 生成带 SVG 因果图可视化的 HTML 报告，包含传导路径图、科室影响热力图、时间线图
 */

import type {
  SimulationResult,
  SimulationConfig,
  RankedNode,
  DeptSummary,
  TimelineEntry,
  NodeImpact,
  QCNode,
  QCEdge
} from '../types/index.js';

import { CausalGraph } from '../models/CausalGraph.js';

export class HtmlReporter {
  private config: SimulationConfig;
  private result: SimulationResult;

  constructor(config: SimulationConfig, result: SimulationResult) {
    this.config = config;
    this.result = result;
  }

  /**
   * 生成完整 HTML 报告
   */
  generateReport(): string {
    const { graph } = this.getGraphFromConfig();
    const rankedNodes = this.rankNodes();
    const deptSummary = this.calculateDeptSummary();

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>质控事件影响传导分析报告 - ${this.result.eventName}</title>
  <style>
    ${this.getInlineStyles()}
  </style>
</head>
<body>
  <div class="container">
    <header class="report-header">
      <h1>质控事件影响传导分析报告</h1>
      <div class="event-info">
        <p><strong>事件名称：</strong>${this.result.eventName}</p>
        <p><strong>事件类型：</strong>${this.result.config.seedEvent.type}</p>
        <p><strong>来源科室：</strong>${this.result.config.seedEvent.sourceDept}</p>
        <p><strong>严重程度：</strong><span class="severity-${this.result.config.seedEvent.severity}">${this.getSeverityLabel(this.result.config.seedEvent.severity)}</span></p>
        <p><strong>模拟迭代：</strong>${this.result.metadata.iterationsRun} 次</p>
        <p><strong>模拟耗时：</strong>${this.result.metadata.durationMs} ms</p>
        <p><strong>生成时间：</strong>${new Date(this.result.metadata.timestamp).toLocaleString('zh-CN')}</p>
      </div>
    </header>

    <section class="section">
      <h2>一、因果传导路径图</h2>
      <div class="svg-container">
        ${this.renderCausalGraphSvg(graph)}
      </div>
      <div class="legend">
        <h3>图例</h3>
        <div class="legend-items">
          <div class="legend-item">
            <span class="legend-color" style="background: #4CAF50;"></span>
            <span>科室节点</span>
          </div>
          <div class="legend-item">
            <span class="legend-color" style="background: #2196F3;"></span>
            <span>指标节点</span>
          </div>
          <div class="legend-item">
            <span class="legend-color" style="background: #9C27B0;"></span>
            <span>管理层级节点</span>
          </div>
          <div class="legend-item">
            <span class="legend-color" style="background: #FF5722;"></span>
            <span>被触发节点（高风险）</span>
          </div>
          <div class="legend-item">
            <span class="legend-color" style="background: #FFEB3B;"></span>
            <span>被触发节点（中风险）</span>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <h2>二、科室影响热力图</h2>
      <div class="svg-container">
        ${this.renderDeptHeatmap(deptSummary)}
      </div>
    </section>

    <section class="section">
      <h2>三、传导时间线</h2>
      <div class="svg-container">
        ${this.renderTimelineChart(this.result.timeline)}
      </div>
    </section>

    <section class="section">
      <h2>四、影响排名（Top 20）</h2>
      ${this.renderImpactTable(rankedNodes)}
    </section>

    <section class="section">
      <h2>五、各时间窗口聚合评分</h2>
      ${this.renderAggregatedScores()}
    </section>

    <section class="section">
      <h2>六、传导节点详情</h2>
      ${this.renderNodeImpactsTable()}
    </section>

    <footer class="report-footer">
      <p>本报告由质控事件影响传导模拟器自动生成</p>
    </footer>
  </div>
</body>
</html>`;
  }

  /**
   * 生成 SVG 因果图
   */
  renderCausalGraphSvg(graph: CausalGraph, width = 900, height = 600): string {
    const nodes = graph.getAllNodes();
    const edges = graph.getAllEdges();
    const triggeredNodeIds = new Set(this.result.nodeImpacts.filter(n => n.probability > 0.3).map(n => n.nodeId));

    // 计算节点位置（力导向布局简化版）
    const nodePositions = this.calculateNodePositions(nodes, width, height);

    // 生成节点 SVG
    const nodeSvgs = nodes.map(node => {
      const pos = nodePositions.get(node.id)!;
      const isTriggered = triggeredNodeIds.has(node.id);
      const nodeImpact = this.result.nodeImpacts.find(n => n.nodeId === node.id);
      const probability = nodeImpact?.probability || 0;

      let fillColor = this.getNodeColor(node.type);
      let strokeColor = '#333';
      let strokeWidth = 2;
      let opacity = 0.7;

      if (isTriggered) {
        if (probability > 0.7) {
          fillColor = '#FF5722';
          strokeColor = '#B71C1C';
          strokeWidth = 3;
        } else if (probability > 0.5) {
          fillColor = '#FF9800';
          strokeColor = '#E65100';
          strokeWidth = 3;
        } else if (probability > 0.3) {
          fillColor = '#FFEB3B';
          strokeColor = '#F57F17';
          strokeWidth = 2;
        }
        opacity = 1;
      }

      const label = node.name.length > 8 ? node.name.substring(0, 7) + '...' : node.name;
      const probText = probability > 0 ? `${(probability * 100).toFixed(0)}%` : '';

      return `
        <g class="node" transform="translate(${pos.x}, ${pos.y})">
          <circle r="${this.getNodeRadius(node.type)}" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" opacity="${opacity}"/>
          <text class="node-label" text-anchor="middle" dy="0.35em" font-size="10">${label}</text>
          ${probText ? `<text class="node-prob" text-anchor="middle" dy="1.5em" font-size="9" fill="#666">${probText}</text>` : ''}
        </g>
      `;
    }).join('');

    // 生成边 SVG
    const edgeSvgs = edges.map(edge => {
      const sourcePos = nodePositions.get(edge.sourceId);
      const targetPos = nodePositions.get(edge.targetId);
      if (!sourcePos || !targetPos) return '';

      const isHighProb = edge.transmissionProb > 0.6;
      const strokeColor = isHighProb ? '#E91E63' : '#999';
      const strokeWidth = isHighProb ? 2.5 : 1.5;

      // 计算边的起点和终点（考虑节点半径）
      const dx = targetPos.x - sourcePos.x;
      const dy = targetPos.y - sourcePos.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const sourceRadius = this.getNodeRadius(this.config.causalGraph.nodes.find(n => n.id === edge.sourceId)?.type || 'department');
      const targetRadius = this.getNodeRadius(this.config.causalGraph.nodes.find(n => n.id === edge.targetId)?.type || 'department');

      const startX = sourcePos.x + (dx / dist) * sourceRadius;
      const startY = sourcePos.y + (dy / dist) * sourceRadius;
      const endX = targetPos.x - (dx / dist) * targetRadius;
      const endY = targetPos.y - (dy / dist) * targetRadius;

      // 计算箭头位置
      const arrowSize = 6;
      const angle = Math.atan2(dy, dx);
      const arrowX = endX - Math.cos(angle) * (targetRadius + arrowSize);
      const arrowY = endY - Math.sin(angle) * (targetRadius + arrowSize);

      return `
        <line class="edge" x1="${startX}" y1="${startY}" x2="${endX}" y2="${endY}"
              stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-opacity="0.7"
              marker-end="url(#arrowhead)"/>
      `;
    }).join('');

    return `
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
        <defs>
          <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
            <polygon points="0 0, 10 3.5, 0 7" fill="#666"/>
          </marker>
        </defs>
        <g class="edges">${edgeSvgs}</g>
        <g class="nodes">${nodeSvgs}</g>
      </svg>
    `;
  }

  /**
   * 生成科室热力图 SVG
   */
  renderDeptHeatmap(deptSummary: DeptSummary[], width = 700, height = 400): string {
    if (deptSummary.length === 0) {
      return '<p class="no-data">暂无科室数据</p>';
    }

    const sortedDepts = [...deptSummary].sort((a, b) => b.score - a.score);
    const maxScore = Math.max(...sortedDepts.map(d => d.score), 1);

    const barWidth = Math.min(60, (width - 150) / sortedDepts.length);
    const chartHeight = height - 80;
    const maxBarHeight = chartHeight - 40;

    const bars = sortedDepts.map((dept, index) => {
      const barHeight = (dept.score / maxScore) * maxBarHeight;
      const x = 100 + index * (barWidth + 10);
      const y = chartHeight - barHeight;
      const color = this.getRiskColor(dept.riskLevel);
      const label = dept.deptName.length > 6 ? dept.deptName.substring(0, 5) + '..' : dept.deptName;

      return `
        <g class="bar-group">
          <rect x="${x}" y="${y}" width="${barWidth}" height="${barHeight}" fill="${color}" rx="3">
            <title>${dept.deptName}: ${dept.score.toFixed(1)}分 (${dept.riskLevel})</title>
          </rect>
          <text x="${x + barWidth / 2}" y="${chartHeight + 15}" text-anchor="middle" font-size="10" transform="rotate(-45, ${x + barWidth / 2}, ${chartHeight + 15})">${label}</text>
          <text x="${x + barWidth / 2}" y="${y - 5}" text-anchor="middle" font-size="9" fill="#333">${dept.score.toFixed(1)}</text>
        </g>
      `;
    }).join('');

    return `
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
        <g class="heatmap">
          ${bars}
        </g>
        <g class="axis-label" transform="translate(30, ${chartHeight / 2})">
          <text transform="rotate(-90)" text-anchor="middle" font-size="12">影响评分</text>
        </g>
        <g class="title" transform="translate(${width / 2}, 20)">
          <text text-anchor="middle" font-size="14" font-weight="bold">科室影响评分排名</text>
        </g>
      </svg>
    `;
  }

  /**
   * 生成时间线 SVG
   */
  renderTimelineChart(timeline: TimelineEntry[], width = 800, height = 350): string {
    if (timeline.length === 0) {
      return '<p class="no-data">暂无时间线数据</p>';
    }

    const chartPadding = { top: 40, right: 40, bottom: 60, left: 70 };
    const chartWidth = width - chartPadding.left - chartPadding.right;
    const chartHeight = height - chartPadding.top - chartPadding.bottom;

    const maxWeek = Math.max(...timeline.map(t => t.week), 1);
    const maxCumulative = Math.max(...timeline.map(t => t.cumulativeTriggeredCount), 1);

    const xScale = (week: number) => chartPadding.left + (week / maxWeek) * chartWidth;
    const yScale = (count: number) => chartPadding.top + chartHeight - (count / maxCumulative) * chartHeight;

    // 生成折线数据点
    const cumulativePoints = timeline.map(t => `${xScale(t.week)},${yScale(t.cumulativeTriggeredCount)}`).join(' ');
    const newPoints = timeline.map(t => `${xScale(t.week)},${yScale(t.newTriggeredCount)}`).join(' ');

    // X 轴标签
    const xAxisLabels = timeline.map(t => {
      return `
        <text x="${xScale(t.week)}" y="${chartPadding.top + chartHeight + 20}" text-anchor="middle" font-size="11">
          第${t.week}周
        </text>
      `;
    }).join('');

    // Y 轴网格线和标签
    const yGridLines = [];
    const yTicks = 5;
    for (let i = 0; i <= yTicks; i++) {
      const y = chartPadding.top + (i / yTicks) * chartHeight;
      const value = Math.round(maxCumulative * (1 - i / yTicks));
      yGridLines.push(`
        <line x1="${chartPadding.left}" y1="${y}" x2="${chartPadding.left + chartWidth}" y2="${y}" stroke="#eee" stroke-dasharray="3,3"/>
        <text x="${chartPadding.left - 10}" y="${y + 4}" text-anchor="end" font-size="10">${value}</text>
      `);
    }

    return `
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
        <g class="grid">${yGridLines.join('')}</g>
        <g class="x-axis-labels">${xAxisLabels}</g>

        <!-- 累计触发数量折线 -->
        <polyline points="${cumulativePoints}" fill="none" stroke="#2196F3" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="${xScale(timeline[timeline.length - 1].week)}" cy="${yScale(timeline[timeline.length - 1].cumulativeTriggeredCount)}" r="5" fill="#2196F3"/>

        <!-- 新增触发数量折线 -->
        <polyline points="${newPoints}" fill="none" stroke="#4CAF50" stroke-width="2" stroke-dasharray="5,5" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="${xScale(timeline[timeline.length - 1].week)}" cy="${yScale(timeline[timeline.length - 1].newTriggeredCount)}" r="4" fill="#4CAF50"/>

        <!-- 轴标签 -->
        <text x="${chartPadding.left + chartWidth / 2}" y="${height - 15}" text-anchor="middle" font-size="12">时间（周）</text>
        <text x="20" y="${chartPadding.top + chartHeight / 2}" text-anchor="middle" font-size="12" transform="rotate(-90, 20, ${chartPadding.top + chartHeight / 2})">触发节点数</text>

        <!-- 图例 -->
        <g transform="translate(${chartPadding.left + chartWidth - 200}, ${chartPadding.top - 25})">
          <line x1="0" y1="0" x2="30" y2="0" stroke="#2196F3" stroke-width="3"/>
          <text x="35" y="4" font-size="11">累计触发</text>
          <line x1="90" y1="0" x2="120" y2="0" stroke="#4CAF50" stroke-width="2" stroke-dasharray="5,5"/>
          <text x="125" y="4" font-size="11">新增触发</text>
        </g>

        <!-- 数据点提示 -->
        <g class="data-points">
          ${timeline.map(t => `
            <g class="data-point" transform="translate(${xScale(t.week)}, ${yScale(t.cumulativeTriggeredCount)})">
              <circle r="8" fill="transparent">
                <title>第${t.week}周: 累计${t.cumulativeTriggeredCount}个节点, 新增${t.newTriggeredCount}个</title>
              </circle>
            </g>
          `).join('')}
        </g>
      </svg>
    `;
  }

  /**
   * 生成影响排名表格
   */
  renderImpactTable(rankedNodes: RankedNode[]): string {
    const top20 = rankedNodes.slice(0, 20);

    const rows = top20.map(node => {
      const riskLevel = this.getRiskLevelFromProb(node.probability);
      const riskColor = this.getRiskColor(riskLevel);

      return `
        <tr>
          <td class="rank">${node.rank}</td>
          <td>${node.nodeName}</td>
          <td>${this.getNodeTypeLabel(node.nodeType)}</td>
          <td style="color: ${riskColor}; font-weight: bold;">${(node.probability * 100).toFixed(1)}%</td>
          <td>
            <div class="score-bar">
              <div class="score-fill" style="width: ${node.score}%; background: ${riskColor};"></div>
            </div>
            ${node.score.toFixed(1)}
          </td>
          <td>${node.deptId || '-'}</td>
        </tr>
      `;
    }).join('');

    return `
      <table class="impact-table">
        <thead>
          <tr>
            <th>排名</th>
            <th>节点名称</th>
            <th>节点类型</th>
            <th>触发概率</th>
            <th>影响评分</th>
            <th>科室ID</th>
          </tr>
        </thead>
        <tbody>
          ${rows}
        </tbody>
      </table>
    `;
  }

  /**
   * 生成聚合评分表格
   */
  renderAggregatedScores(): string {
    const rows = this.result.aggregatedScores.map(score => {
      const riskColor = this.getRiskColor(score.riskLevel);

      return `
        <tr>
          <td>${score.timeWindow} 周</td>
          <td style="color: ${riskColor}; font-weight: bold;">${score.riskLevel.toUpperCase()}</td>
          <td>${score.score.toFixed(1)}</td>
          <td>${score.affectedNodes}</td>
          <td>${score.affectedDepts}</td>
        </tr>
      `;
    }).join('');

    return `
      <table class="score-table">
        <thead>
          <tr>
            <th>时间窗口</th>
            <th>风险等级</th>
            <th>综合评分</th>
            <th>受影响节点数</th>
            <th>受影响科室数</th>
          </tr>
        </thead>
        <tbody>
          ${rows}
        </tbody>
      </table>
    `;
  }

  /**
   * 生成节点影响详情表格
   */
  renderNodeImpactsTable(): string {
    const sortedImpacts = [...this.result.nodeImpacts]
      .filter(n => n.probability > 0)
      .sort((a, b) => b.probability - a.probability)
      .slice(0, 30);

    const rows = sortedImpacts.map(impact => {
      const riskLevel = this.getRiskLevelFromProb(impact.probability);
      const riskColor = this.getRiskColor(riskLevel);
      const node = this.config.causalGraph.nodes.find(n => n.id === impact.nodeId);

      return `
        <tr>
          <td>${impact.nodeName}</td>
          <td>${this.getNodeTypeLabel(impact.nodeType)}</td>
          <td style="color: ${riskColor}; font-weight: bold;">${(impact.probability * 100).toFixed(1)}%</td>
          <td>${impact.triggeredCount} / ${this.result.metadata.iterationsRun}</td>
          <td>${impact.avgSeverity.toFixed(2)}</td>
          <td>${impact.avgFirstTriggerWeek > 0 ? `第 ${impact.avgFirstTriggerWeek.toFixed(1)} 周` : '-'}</td>
          <td>${node?.deptId || '-'}</td>
        </tr>
      `;
    }).join('');

    return `
      <table class="impact-table">
        <thead>
          <tr>
            <th>节点名称</th>
            <th>类型</th>
            <th>触发概率</th>
            <th>触发次数/总迭代</th>
            <th>平均严重度</th>
            <th>首次触发周数</th>
            <th>科室</th>
          </tr>
        </thead>
        <tbody>
          ${rows || '<tr><td colspan="7" class="no-data">暂无数据</td></tr>'}
        </tbody>
      </table>
    `;
  }

  // ==================== 辅助方法 ====================

  private getGraphFromConfig(): { graph: CausalGraph } {
    const graph = CausalGraph.fromData(this.config.causalGraph);
    return { graph };
  }

  private rankNodes(): RankedNode[] {
    const totalIterations = this.result.metadata.iterationsRun;
    const scored: RankedNode[] = this.result.nodeImpacts
      .filter(n => n.probability > 0)
      .map((impact, index) => {
        const node = this.config.causalGraph.nodes.find(n => n.id === impact.nodeId);
        const score = impact.probability * 100 * (node?.impactWeights.sensitivity || 1);
        return {
          rank: index + 1,
          nodeId: impact.nodeId,
          nodeName: impact.nodeName,
          nodeType: impact.nodeType,
          score,
          probability: impact.probability,
          deptId: node?.deptId
        };
      })
      .sort((a, b) => b.score - a.score)
      .map((n, i) => ({ ...n, rank: i + 1 }));

    return scored;
  }

  private calculateDeptSummary(): DeptSummary[] {
    const deptMap = new Map<string, DeptSummary>();

    for (const impact of this.result.nodeImpacts) {
      const node = this.config.causalGraph.nodes.find(n => n.id === impact.nodeId);
      if (!node?.deptId) continue;

      if (!deptMap.has(node.deptId)) {
        deptMap.set(node.deptId, {
          deptId: node.deptId,
          deptName: node.deptId,
          affectedNodes: 0,
          score: 0,
          riskLevel: 'low',
          nodeDetails: []
        });
      }

      const dept = deptMap.get(node.deptId)!;
      dept.affectedNodes++;
      dept.score += impact.probability * 100;
      dept.nodeDetails.push({
        nodeId: impact.nodeId,
        nodeName: impact.nodeName,
        probability: impact.probability,
        score: impact.probability * 100
      });
    }

    const summaries = Array.from(deptMap.values());
    for (const dept of summaries) {
      dept.score = dept.score / Math.max(dept.affectedNodes, 1);
      dept.riskLevel = this.getRiskLevelFromScore(dept.score);
    }

    return summaries;
  }

  private calculateNodePositions(nodes: QCNode[], width: number, height: number): Map<string, { x: number; y: number }> {
    const positions = new Map<string, { x: number; y: number }>();

    // 按类型分组
    const deptNodes = nodes.filter(n => n.type === 'department');
    const indicatorNodes = nodes.filter(n => n.type === 'indicator');
    const mgmtNodes = nodes.filter(n => n.type === 'management');

    // 简单分层布局
    const cols = Math.ceil(Math.sqrt(nodes.length));
    let index = 0;

    // 管理层级在上
    mgmtNodes.forEach((node, i) => {
      const x = width / 2 + (i - mgmtNodes.length / 2) * 80;
      positions.set(node.id, { x, y: 60 });
    });

    // 指标在中间
    indicatorNodes.forEach((node, i) => {
      const x = width / 2 + (i - indicatorNodes.length / 2) * 80;
      positions.set(node.id, { x, y: height / 2 });
    });

    // 科室在下
    deptNodes.forEach((node, i) => {
      const x = 100 + (i % cols) * ((width - 150) / Math.max(cols - 1, 1));
      const y = height - 80;
      positions.set(node.id, { x, y });
    });

    // 没有分配到任何位置的节点
    nodes.forEach(node => {
      if (!positions.has(node.id)) {
        positions.set(node.id, {
          x: 100 + (index % cols) * ((width - 150) / Math.max(cols - 1, 1)),
          y: 100 + Math.floor(index / cols) * 100
        });
        index++;
      }
    });

    return positions;
  }

  private getNodeColor(type: string): string {
    switch (type) {
      case 'department': return '#4CAF50';
      case 'indicator': return '#2196F3';
      case 'management': return '#9C27B0';
      default: return '#9E9E9E';
    }
  }

  private getNodeRadius(type: string): number {
    switch (type) {
      case 'department': return 28;
      case 'indicator': return 24;
      case 'management': return 22;
      default: return 20;
    }
  }

  private getRiskLevelFromProb(prob: number): 'low' | 'medium' | 'high' | 'critical' {
    if (prob > 0.7) return 'critical';
    if (prob > 0.5) return 'high';
    if (prob > 0.3) return 'medium';
    return 'low';
  }

  private getRiskLevelFromScore(score: number): 'low' | 'medium' | 'high' | 'critical' {
    if (score > 70) return 'critical';
    if (score > 50) return 'high';
    if (score > 30) return 'medium';
    return 'low';
  }

  private getRiskColor(level: string): string {
    switch (level) {
      case 'critical': return '#D32F2F';
      case 'high': return '#F57C00';
      case 'medium': return '#FFC107';
      case 'low': return '#4CAF50';
      default: return '#9E9E9E';
    }
  }

  private getSeverityLabel(severity: string): string {
    switch (severity) {
      case 'critical': return '严重';
      case 'high': return '高';
      case 'medium': return '中';
      case 'low': return '低';
      default: return severity;
    }
  }

  private getNodeTypeLabel(type: string): string {
    switch (type) {
      case 'department': return '科室';
      case 'indicator': return '指标';
      case 'management': return '管理';
      default: return type;
    }
  }

  private getInlineStyles(): string {
    return `
      * {
        margin: 0;
        padding: 0;
        box-sizing: border-box;
      }

      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
        background: #f5f5f5;
        color: #333;
        line-height: 1.6;
      }

      .container {
        max-width: 1200px;
        margin: 0 auto;
        padding: 20px;
      }

      .report-header {
        background: linear-gradient(135deg, #1976D2, #42A5F5);
        color: white;
        padding: 30px;
        border-radius: 10px;
        margin-bottom: 30px;
        box-shadow: 0 4px 15px rgba(0,0,0,0.1);
      }

      .report-header h1 {
        font-size: 28px;
        margin-bottom: 20px;
        text-align: center;
      }

      .event-info {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
        gap: 15px;
        background: rgba(255,255,255,0.15);
        padding: 20px;
        border-radius: 8px;
      }

      .event-info p {
        margin: 5px 0;
        font-size: 14px;
      }

      .severity-critical { color: #FF5252; font-weight: bold; }
      .severity-high { color: #FF9800; font-weight: bold; }
      .severity-medium { color: #FFC107; font-weight: bold; }
      .severity-low { color: #4CAF50; font-weight: bold; }

      .section {
        background: white;
        border-radius: 10px;
        padding: 25px;
        margin-bottom: 25px;
        box-shadow: 0 2px 10px rgba(0,0,0,0.05);
      }

      .section h2 {
        color: #1976D2;
        font-size: 20px;
        margin-bottom: 20px;
        padding-bottom: 10px;
        border-bottom: 2px solid #E3F2FD;
      }

      .svg-container {
        display: flex;
        justify-content: center;
        align-items: center;
        overflow-x: auto;
        padding: 15px 0;
      }

      .svg-container svg {
        max-width: 100%;
        height: auto;
      }

      .legend {
        margin-top: 20px;
        padding: 15px;
        background: #f8f9fa;
        border-radius: 8px;
      }

      .legend h3 {
        font-size: 14px;
        color: #666;
        margin-bottom: 10px;
      }

      .legend-items {
        display: flex;
        flex-wrap: wrap;
        gap: 15px;
      }

      .legend-item {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: #555;
      }

      .legend-color {
        width: 16px;
        height: 16px;
        border-radius: 50%;
        display: inline-block;
      }

      table {
        width: 100%;
        border-collapse: collapse;
        margin-top: 15px;
        font-size: 13px;
      }

      th, td {
        padding: 10px 8px;
        text-align: left;
        border-bottom: 1px solid #e0e0e0;
      }

      th {
        background: #f5f5f5;
        font-weight: 600;
        color: #555;
        position: sticky;
        top: 0;
      }

      tr:hover {
        background: #f8f9fa;
      }

      .rank {
        font-weight: bold;
        color: #1976D2;
        text-align: center;
        width: 50px;
      }

      .score-bar {
        width: 80px;
        height: 8px;
        background: #e0e0e0;
        border-radius: 4px;
        display: inline-block;
        vertical-align: middle;
        margin-right: 8px;
        overflow: hidden;
      }

      .score-fill {
        height: 100%;
        border-radius: 4px;
        transition: width 0.3s ease;
      }

      .score-table {
        max-width: 600px;
        margin: 0 auto;
      }

      .no-data {
        text-align: center;
        color: #999;
        padding: 40px;
        font-style: italic;
      }

      .report-footer {
        text-align: center;
        color: #999;
        font-size: 12px;
        padding: 20px;
        margin-top: 30px;
      }

      @media (max-width: 768px) {
        .container {
          padding: 10px;
        }

        .report-header h1 {
          font-size: 22px;
        }

        .event-info {
          grid-template-columns: 1fr;
        }

        table {
          font-size: 11px;
        }

        th, td {
          padding: 6px 4px;
        }
      }
    `;
  }
}

export default HtmlReporter;