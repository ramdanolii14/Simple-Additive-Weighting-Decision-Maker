# Simple Additive Weighting (SAW) Decision Maker

A lightweight web based decision support system built with Rust and Axum using the Simple Additive Weighting (SAW) method.

## Features

- Dynamic criteria management from C1 to Cn with customizable names, weights, and benefit or cost attributes
- Optional validation requiring total criteria weight to equal 100 before proceeding
- Dynamic alternative and score matrix input
- Automatic normalization and preference score ranking calculated in Rust
- Step by step interface covering Criteria, Alternatives, and Results
- Automatic browser state persistence via localStorage with a Clear Cache reset option
- CSV export for normalized scores and final rankings

## Project Structure

```text
saw_decision_maker/
|-- Cargo.toml
`-- src/
    `-- main.rs
```

## Prerequisites

- Rust and Cargo (edition 2021 or newer)

## Getting Started

1. Clone the repository:

```bash
git clone https://github.com/ramdanolii14/Simple-Additive-Weighting-Decision-Maker.git
cd saw_decision_maker
```

2. Run the application:

```bash
cargo run --release
```

3. Open your browser and navigate to:

```text
http://127.0.0.1:3000
```

## Usage

1. **Criteria:** Add criteria (C1, C2, and so on), enter each criterion name, assign a weight, and select either `Benefit` (higher is better) or `Cost` (lower is better).
2. **Alternatives:** Add candidate options and fill in the raw numeric values for each criterion (all values must be greater than 0).
3. **Results:** View the normalized matrix, preference scores, and ranked recommendations, or export the table to `hasil_saw.csv`.

## License

This project is open source and available under the MIT License.
