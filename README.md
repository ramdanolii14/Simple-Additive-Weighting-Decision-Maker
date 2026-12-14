# Simple Additive Weighting Decision Maker

A Rust-based decision support system that applies the Simple Additive Weighting (SAW) method. The interface follows the workflow and visual language of the companion SAW Rework project, while the calculation engine is implemented entirely in Rust.

## Features

- Dashboard with workspace statistics and a guided decision-making workflow
- Dynamic alternative and criterion management
- Benefit and cost criterion types
- Editable criterion weights with optional validation that the input total equals 100
- Interactive weight distribution and preference ranking charts
- Decision matrix input using integer scores from 1 to 5
- Rust calculation engine for weight normalization, benefit/cost normalization, weighted matrices, preference values, and ranking
- Result tables for the decision matrix, normalized matrix, and weighted matrix
- CSV export
- Automatic local workspace persistence in the browser
- Responsive layout for desktop and mobile screens

## Requirements

- Rust and Cargo (edition 2021 or newer)

## Run

Clone the repository and start the application:

```bash
git clone https://github.com/ramdanolii14/Simple-Additive-Weighting-Decision-Maker.git
cd Simple-Additive-Weighting-Decision-Maker
cargo run --release
```

Open `http://127.0.0.1:3000` in your browser.

The server binds to `127.0.0.1` by default. Set the `PORT` environment variable to use another port.

## SAW calculation

For a benefit criterion:

`r_ij = x_ij / max(x_j)`

For a cost criterion:

`r_ij = min(x_j) / x_ij`

Weights are normalized by dividing each input weight by the total weight:

`w_j = weight_j / sum(weight)`

The preference value is calculated as:

`V_i = sum(w_j * r_ij)`

Alternatives are ranked from the highest preference value to the lowest. Ranking uses full precision values before display rounding.

## Charts

Charts are rendered with Chart.js. The weight doughnut chart and ranking bar chart support hover tooltips, selection, and animated updates. A lightweight SVG/CSS fallback keeps the data visible when the Chart.js CDN cannot be reached.

## Tests

Run formatting, unit tests, and a compilation check:

```bash
cargo fmt --check
cargo test
cargo check
```

## License

MIT
