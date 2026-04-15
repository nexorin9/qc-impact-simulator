[Build: OK] QC Event Impact Propagation Simulator

Models quality control events (anomalous indicators, defect records, rectification notices) as a causal propagation network, using Monte Carlo simulation to predict "if this anomaly goes untreated, which departments/indicators/management levels will erupt in 3/6/12 weeks."

## Core Features

- **Causal Graph Data Model**: Models QC events, departments, indicators, and management levels as nodes and edges
- **Monte Carlo Simulation Engine**: Executes multiple random walk simulations, calculating trigger probability and impact scores for each node
- **Impact Score Calculator**: Computes comprehensive impact scores for each node, supporting multiple time windows (3/6/12 weeks)
- **HTML Visualization Report**: Generates HTML reports with SVG causal graph visualization, including propagation path diagrams, department impact heatmaps, and timeline charts
- **CLI Interactive Tool**: Provides commands such as simulate, report, export, and interactive

## Tech Stack

- Node.js / TypeScript
- No external CDN dependencies (HTML contains inline CSS and SVG)

## Installation

```bash
npm install
```

## Build

```bash
npm run build
```

## Usage

### CLI Commands

```bash
# List all available seed events
npm start -- list-events

# Run simulation
npm start -- simulate --event <event-id> --iterations <count> --windows <3,6,12>

# Generate HTML report
npm start -- report --input <result-file>

# Export results to CSV
npm start -- export --format csv --output <output-path>

# Interactive mode
npm start -- interactive
```

### CLI Command Reference

#### list-events
Lists all available QC events, displaying event ID, name, source department, severity, and type.

```bash
npm start -- list-events
```

#### simulate
Runs QC event impact simulation.

| Option | Description | Default |
|--------|-------------|---------|
| `-e, --event <id>` | Event ID (e.g., `event-infection-spike`) or event JSON file path | Required |
| `-i, --iterations <number>` | Number of simulation iterations | 1000 |
| `-w, --windows <windows>` | Time windows, comma-separated | 3,6,12 |
| `-o, --output <path>` | Result output path (JSON format) | - |

```bash
# Run simulation with default event
npm start -- simulate --event event-infection-spike --iterations 500 --windows 3,6,12

# Use custom event file
npm start -- simulate --event ./data/my-event.json --iterations 1000

# Specify output path
npm start -- simulate --event event-infection-spike --iterations 1000 --output data/result.json
```

#### report
Generates HTML report from simulation results (JSON).

| Option | Description | Default |
|--------|-------------|---------|
| `-i, --input <path>` | Simulation result file path (JSON) | Required |
| `-o, --output <path>` | HTML report output path | Required |

```bash
npm start -- report --input data/result.json --output data/report.html
```

#### export
Exports simulation results in CSV or JSON format.

| Option | Description | Default |
|--------|-------------|---------|
| `-i, --input <path>` | Simulation result file path (JSON) | Required |
| `-f, --format <format>` | Output format (csv\|json) | Required |
| `-o, --output <path>` | Output file path | Required |

```bash
# Export as CSV
npm start -- export --input data/result.json --format csv --output data/result.csv

# Export as JSON
npm start -- export --input data/result.json --format json --output data/result.json
```

#### interactive
Starts an interactive Q&A mode that guides users through event and parameter selection.

```bash
npm start -- interactive
```

### Using as a Module

```typescript
import { runSimulation, generateFullReport } from './src/index';

const result = runSimulation(config);
const htmlReport = generateFullReport(config);
```

## Project Structure

```
qc-impact-simulator/
├── data/               # Sample data and output directory
├── src/
│   ├── cli/           # CLI entry point
│   ├── data/          # Synthetic data generator
│   ├── loaders/       # Data loaders
│   ├── models/        # Causal graph model
│   ├── scoring/       # Impact score calculator
│   ├── simulator/     # Monte Carlo simulation engine
│   ├── reporters/     # HTML report generator
│   └── types/         # TypeScript type definitions
├── package.json
├── tsconfig.json
└── README.md
```

## Environment Configuration

The project supports configuration via environment variables. Refer to the `.env.example` file:

```bash
# Copy example configuration
cp .env.example .env

# Edit configuration
# RANDOM_SEED=42      # Random number seed; if empty, uses timestamp
# OUTPUT_DIR=data     # Output directory
# LOG_LEVEL=info     # Log level
```

## Sample Data

Sample causal graphs and seed events are located in the `data/` directory:
- `data/sample-graph.json` - Sample causal graph
- `data/sample-events.json` - Sample seed events

### Loading Custom Causal Graph Data

To use a custom causal graph for simulation, create a JSON file conforming to the following format:

**Causal Graph Format (graph.json)**:
```json
{
  "nodes": [
    {
      "id": "dept-internal-medicine",
      "name": "Internal Medicine",
      "type": "department",
      "impactWeights": { "critical": 1.0, "high": 0.8, "medium": 0.5, "low": 0.2 }
    },
    {
      "id": "indicator-infection-rate",
      "name": "Infection Rate",
      "type": "indicator",
      "deptId": "dept-internal-medicine",
      "impactWeights": { "critical": 1.0, "high": 0.9, "medium": 0.6, "low": 0.3 }
    }
  ],
  "edges": [
    {
      "sourceId": "event-infection-spike",
      "targetId": "dept-internal-medicine",
      "transmissionProb": 0.7,
      "delayWeeks": 2,
      "impactMultiplier": 1.5
    }
  ]
}
```

**Event Format (events.json)**:
```json
[
  {
    "id": "event-infection-spike",
    "name": "Infection Rate Spike",
    "sourceDept": "Laboratory",
    "severity": "high",
    "type": "indicator_anomaly",
    "createdAt": "2024-01-15T08:00:00Z"
  }
]
```

Loading custom data:
```bash
# Use custom event file
npm start -- simulate --event ./data/my-event.json --iterations 1000

# Use default graph structure + custom event
npm start -- simulate --event ./data/my-event.json --output ./data/result.json
```

## Output File Format Description

### HTML Report Structure

The generated HTML report contains the following main sections:

| Section | Description |
|---------|-------------|
| Causal Graph Visualization | SVG-rendered node relationship diagram, nodes colored by type (department=blue, indicator=orange, management=purple), triggered nodes highlighted |
| Department Impact Heatmap | Visualization of impact severity per department, color gradient from green (low) to red (high) |
| Timeline Chart | Cumulative and new trend line chart of propagation spread |
| Top 20 High-Risk Nodes | Top 20 nodes sorted by impact score |
| Aggregated Scores per Time Window | Risk score summary for 3/6/12 week time points |
| Node Impact Details | Detailed probability and score data for all affected nodes |

### CSV Export Field Description

The exported CSV file contains the following fields:

| Field | Description |
|-------|-------------|
| nodeId | Node ID |
| nodeName | Node name |
| nodeType | Node type (department/indicator/management) |
| deptId | Department ID (indicator nodes only) |
| probability | Trigger probability (0-1) |
| severity | Severity |
| week3Score | Week 3 score |
| week6Score | Week 6 score |
| week12Score | Week 12 score |
| cumulativeScore | Cumulative score |
| rank | Risk ranking |

### JSON Result File Structure

Simulation results are saved in JSON format, containing:
- `metadata`: Simulation metadata (iterations, time windows, duration)
- `config`: Simulation configuration
- `seedEvent`: Seed event
- `nodeImpacts`: Impact results for each node
- `timeline`: Timeline propagation data
- `aggregatedScores`: Aggregated scores per time window

---

## Support the Author

If you find this project helpful, feel free to buy me a coffee! ☕

![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| Chain | Address |
|-------|---------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
