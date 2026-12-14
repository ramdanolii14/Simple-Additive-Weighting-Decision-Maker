use axum::{
    extract::rejection::JsonRejection,
    http::{header, StatusCode},
    response::{Html, IntoResponse},
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, net::SocketAddr};

const INDEX_HTML: &str = include_str!("../assets/index.html");
const APP_CSS: &str = include_str!("../assets/styles.css");
const APP_JS: &str = include_str!("../assets/app.js");

#[derive(Debug, Deserialize)]
struct CriterionInput {
    id: String,
    name: String,
    weight: f64,
    #[serde(rename = "type")]
    criterion_type: String,
}

#[derive(Debug, Deserialize)]
struct AlternativeInput {
    id: String,
    name: String,
    scores: Vec<f64>,
}

#[derive(Debug, Deserialize)]
struct SawRequest {
    criteria: Vec<CriterionInput>,
    alternatives: Vec<AlternativeInput>,
}

#[derive(Debug, Serialize)]
struct ErrorResponse {
    error: String,
}

#[derive(Debug, Serialize)]
struct WeightResult {
    criterion_id: String,
    name: String,
    weight: f64,
    normalized_weight: f64,
}

#[derive(Debug, Serialize)]
struct CriterionRange {
    criterion_id: String,
    min_value: f64,
    max_value: f64,
}

#[derive(Debug, Serialize)]
struct MatrixRow {
    alternative_id: String,
    name: String,
    values: Vec<f64>,
}

#[derive(Debug, Serialize)]
struct RankedResult {
    rank: usize,
    alternative_id: String,
    alternative_name: String,
    normalized_scores: Vec<f64>,
    weighted_scores: Vec<f64>,
    final_score: f64,
}

#[derive(Debug, Serialize)]
struct SawResponse {
    normalized_weights: Vec<WeightResult>,
    criteria_ranges: Vec<CriterionRange>,
    decision_matrix: Vec<MatrixRow>,
    normalization_matrix: Vec<MatrixRow>,
    weighted_matrix: Vec<MatrixRow>,
    results: Vec<RankedResult>,
}

fn rounded(value: f64) -> f64 {
    (value * 100_000_000.0).round() / 100_000_000.0
}

fn has_max_three_decimal_places(value: f64) -> bool {
    let scaled = value * 1_000.0;
    (scaled - scaled.round()).abs() < 1e-7
}

fn calculate_saw(payload: SawRequest) -> Result<SawResponse, String> {
    let criteria = &payload.criteria;
    let alternatives = &payload.alternatives;

    if criteria.is_empty() {
        return Err("Minimal satu kriteria harus tersedia.".into());
    }
    if alternatives.is_empty() {
        return Err("Minimal satu alternatif harus tersedia.".into());
    }

    let mut criterion_ids = HashSet::new();
    for (index, criterion) in criteria.iter().enumerate() {
        if criterion.id.trim().is_empty() {
            return Err(format!("ID kriteria C{} tidak boleh kosong.", index + 1));
        }
        if !criterion_ids.insert(criterion.id.as_str()) {
            return Err("ID setiap kriteria harus unik.".into());
        }
        if criterion.name.trim().is_empty() {
            return Err(format!("Nama kriteria C{} belum diisi.", index + 1));
        }
        if !criterion.weight.is_finite() || criterion.weight < 0.0 {
            return Err(format!(
                "Bobot kriteria {} harus berupa angka valid dan tidak negatif.",
                criterion.name
            ));
        }
        if criterion.criterion_type != "benefit" && criterion.criterion_type != "cost" {
            return Err(format!(
                "Jenis kriteria {} harus benefit atau cost.",
                criterion.name
            ));
        }
    }

    let mut alternative_ids = HashSet::new();
    for (index, alternative) in alternatives.iter().enumerate() {
        if alternative.id.trim().is_empty() {
            return Err(format!(
                "ID alternatif ke-{} tidak boleh kosong.",
                index + 1
            ));
        }
        if !alternative_ids.insert(alternative.id.as_str()) {
            return Err("ID setiap alternatif harus unik.".into());
        }
        if alternative.name.trim().is_empty() {
            return Err(format!("Nama alternatif ke-{} belum diisi.", index + 1));
        }
        if alternative.scores.len() != criteria.len() {
            return Err(format!(
                "Jumlah nilai {} tidak sesuai dengan jumlah kriteria.",
                alternative.name
            ));
        }
        for (criterion, value) in criteria.iter().zip(&alternative.scores) {
            if !value.is_finite()
                || !(1.0..=5.0).contains(value)
                || !has_max_three_decimal_places(*value)
            {
                return Err(format!(
                    "Nilai {} pada kriteria {} harus berada pada skala 1 sampai 5 dengan maksimal 3 angka di belakang koma.",
                    alternative.name, criterion.name
                ));
            }
        }
    }

    let total_weight: f64 = criteria.iter().map(|item| item.weight).sum();
    if !total_weight.is_finite() || total_weight <= 0.0 {
        return Err("Total bobot harus lebih besar dari 0.".into());
    }

    let normalized_weights: Vec<f64> = criteria
        .iter()
        .map(|criterion| criterion.weight / total_weight)
        .collect();

    let minimums: Vec<f64> = (0..criteria.len())
        .map(|column| {
            alternatives
                .iter()
                .map(|alternative| alternative.scores[column])
                .fold(f64::INFINITY, f64::min)
        })
        .collect();

    let maximums: Vec<f64> = (0..criteria.len())
        .map(|column| {
            alternatives
                .iter()
                .map(|alternative| alternative.scores[column])
                .fold(f64::NEG_INFINITY, f64::max)
        })
        .collect();

    let mut decision_matrix = Vec::with_capacity(alternatives.len());
    let mut normalization_matrix = Vec::with_capacity(alternatives.len());
    let mut weighted_matrix = Vec::with_capacity(alternatives.len());
    let mut ranking = Vec::with_capacity(alternatives.len());

    for alternative in alternatives {
        let mut normalized = Vec::with_capacity(criteria.len());
        let mut weighted = Vec::with_capacity(criteria.len());
        let mut preference_raw = 0.0;

        for (column, criterion) in criteria.iter().enumerate() {
            let value = alternative.scores[column];
            let normalized_value = if criterion.criterion_type == "cost" {
                minimums[column] / value
            } else {
                value / maximums[column]
            };
            let weighted_value = normalized_value * normalized_weights[column];
            normalized.push(normalized_value);
            weighted.push(weighted_value);
            preference_raw += weighted_value;
        }

        decision_matrix.push(MatrixRow {
            alternative_id: alternative.id.clone(),
            name: alternative.name.clone(),
            values: alternative.scores.iter().copied().map(rounded).collect(),
        });
        normalization_matrix.push(MatrixRow {
            alternative_id: alternative.id.clone(),
            name: alternative.name.clone(),
            values: normalized.iter().copied().map(rounded).collect(),
        });
        weighted_matrix.push(MatrixRow {
            alternative_id: alternative.id.clone(),
            name: alternative.name.clone(),
            values: weighted.iter().copied().map(rounded).collect(),
        });
        ranking.push((
            alternative.id.clone(),
            alternative.name.clone(),
            normalized.into_iter().map(rounded).collect::<Vec<_>>(),
            weighted.into_iter().map(rounded).collect::<Vec<_>>(),
            preference_raw,
        ));
    }

    // Sort using full precision so display rounding cannot change the rank.
    ranking.sort_by(|left, right| right.4.total_cmp(&left.4));

    let results = ranking
        .into_iter()
        .enumerate()
        .map(
            |(index, (id, name, normalized_scores, weighted_scores, score))| RankedResult {
                rank: index + 1,
                alternative_id: id,
                alternative_name: name,
                normalized_scores,
                weighted_scores,
                final_score: rounded(score),
            },
        )
        .collect();

    let normalized_weights = criteria
        .iter()
        .enumerate()
        .map(|(index, criterion)| WeightResult {
            criterion_id: criterion.id.clone(),
            name: criterion.name.clone(),
            weight: rounded(criterion.weight),
            normalized_weight: rounded(normalized_weights[index]),
        })
        .collect();

    let criteria_ranges = criteria
        .iter()
        .enumerate()
        .map(|(index, criterion)| CriterionRange {
            criterion_id: criterion.id.clone(),
            min_value: rounded(minimums[index]),
            max_value: rounded(maximums[index]),
        })
        .collect();

    Ok(SawResponse {
        normalized_weights,
        criteria_ranges,
        decision_matrix,
        normalization_matrix,
        weighted_matrix,
        results,
    })
}

async fn index_handler() -> Html<&'static str> {
    Html(INDEX_HTML)
}

async fn css_handler() -> impl IntoResponse {
    ([(header::CONTENT_TYPE, "text/css; charset=utf-8")], APP_CSS)
}

async fn js_handler() -> impl IntoResponse {
    (
        [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
        APP_JS,
    )
}

async fn health_handler() -> Json<serde_json::Value> {
    Json(serde_json::json!({
        "status": "ok",
        "service": "saw-decision-maker",
        "engine": "rust"
    }))
}

async fn calculate_handler(
    payload: Result<Json<SawRequest>, JsonRejection>,
) -> Result<Json<SawResponse>, (StatusCode, Json<ErrorResponse>)> {
    let Json(payload) = payload.map_err(|error| {
        (
            StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: format!("Request JSON tidak valid: {}", error.body_text()),
            }),
        )
    })?;

    calculate_saw(payload).map(Json).map_err(|message| {
        (
            StatusCode::BAD_REQUEST,
            Json(ErrorResponse { error: message }),
        )
    })
}

#[tokio::main]
async fn main() {
    let app = Router::new()
        .route("/", get(index_handler))
        .route("/assets/styles.css", get(css_handler))
        .route("/assets/app.js", get(js_handler))
        .route("/api/health", get(health_handler))
        .route("/api/calculate", post(calculate_handler))
        .fallback(get(index_handler));

    let port = std::env::var("PORT")
        .ok()
        .and_then(|value| value.parse::<u16>().ok())
        .unwrap_or(3000);
    let address = SocketAddr::from(([127, 0, 0, 1], port));
    let listener = tokio::net::TcpListener::bind(address)
        .await
        .expect("Gagal membuka port server SAW");

    println!("SAW Decision Maker berjalan di http://{}", address);
    axum::serve(listener, app)
        .await
        .expect("Server SAW berhenti secara tidak terduga");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_request() -> SawRequest {
        SawRequest {
            criteria: vec![
                CriterionInput {
                    id: "c1".into(),
                    name: "Quality".into(),
                    weight: 2.0,
                    criterion_type: "benefit".into(),
                },
                CriterionInput {
                    id: "c2".into(),
                    name: "Cost".into(),
                    weight: 1.0,
                    criterion_type: "cost".into(),
                },
            ],
            alternatives: vec![
                AlternativeInput {
                    id: "a1".into(),
                    name: "Option A".into(),
                    scores: vec![3.0, 4.0],
                },
                AlternativeInput {
                    id: "a2".into(),
                    name: "Option B".into(),
                    scores: vec![5.0, 2.0],
                },
            ],
        }
    }

    #[test]
    fn calculates_benefit_cost_weights_and_ranking() {
        let result = calculate_saw(sample_request()).unwrap();
        assert_eq!(result.results[0].alternative_id, "a2");
        assert!((result.normalized_weights[0].normalized_weight - 2.0 / 3.0).abs() < 1e-8);
        assert!((result.normalization_matrix[0].values[0] - 0.6).abs() < 1e-8);
        assert!((result.normalization_matrix[0].values[1] - 0.5).abs() < 1e-8);
        assert!((result.results[0].final_score - 1.0).abs() < 1e-8);
        assert_eq!(result.weighted_matrix.len(), 2);
        assert_eq!(result.decision_matrix.len(), 2);
    }

    #[test]
    fn accepts_scores_with_up_to_three_decimal_places() {
        let mut request = sample_request();
        request.alternatives[0].scores = vec![3.125, 4.001];

        let result = calculate_saw(request).unwrap();
        assert_eq!(result.decision_matrix[0].values, vec![3.125, 4.001]);
    }

    #[test]
    fn rejects_scores_with_more_than_three_decimal_places() {
        let mut request = sample_request();
        request.alternatives[0].scores[0] = 2.1234;
        assert!(calculate_saw(request)
            .unwrap_err()
            .contains("maksimal 3 angka"));
    }

    #[test]
    fn rejects_zero_total_weight() {
        let mut request = sample_request();
        request
            .criteria
            .iter_mut()
            .for_each(|item| item.weight = 0.0);
        assert!(calculate_saw(request).unwrap_err().contains("Total bobot"));
    }

    #[test]
    fn rejects_duplicate_ids() {
        let mut request = sample_request();
        request.criteria[1].id = "c1".into();
        assert!(calculate_saw(request).unwrap_err().contains("unik"));
    }

    #[test]
    fn cost_criterion_prefers_the_smallest_value() {
        let result = calculate_saw(sample_request()).unwrap();
        assert!((result.normalization_matrix[1].values[1] - 1.0).abs() < 1e-8);
    }
}
