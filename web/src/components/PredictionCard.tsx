import { useState } from 'react';
import type { Ball, Match, Scoreboard, Bucket, Prediction } from '../types.js';
import { ApiError } from '../api.js';

interface Props {
  match: Match;
  scoreboard: Scoreboard | null;
  balls: Ball[];
  userPredictions: Record<string, Prediction>;
  isAuthenticated: boolean;
  onRequireAuth: () => void;
  onPredict: (innings: number, over: number, bucket: Bucket) => Promise<void>;
}

const BUCKETS: Bucket[] = ['0-5', '6-10', '11+'];

export function PredictionCard({
  match,
  scoreboard,
  balls,
  userPredictions,
  isAuthenticated,
  onRequireAuth,
  onPredict,
}: Props) {
  const [predicting, setPredicting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!scoreboard) {
    return <div className="prediction-card skeleton" />;
  }

  const latest = balls[0];
  const currentCycle = latest?.cycle ?? scoreboard.cycle ?? 1;
  const currentInnings = latest?.innings ?? scoreboard.innings ?? 1;
  const latestOver = latest ? latest.over : -1;
  const targetOver = latestOver + 1;

  const isTargetOutOfBounds = targetOver >= match.overs_per_innings;
  const predKey = `${currentCycle}-${currentInnings}-${targetOver}`;
  const existingPrediction = userPredictions[predKey];

  const handlePredict = async (bucket: Bucket) => {
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    if (predicting || isTargetOutOfBounds || existingPrediction) return;

    setPredicting(true);
    setError(null);
    setSuccessMsg(null);

    try {
      await onPredict(currentInnings, targetOver, bucket);
      setSuccessMsg(`Locked in "${bucket}" for Over ${targetOver + 1}!`);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          onRequireAuth();
          return;
        }
        if (err.code === 'over_locked') {
          setError(`Over ${targetOver + 1} has already started. Wait for the next over!`);
        } else if (err.status === 409) {
          setError(`You already predicted Over ${targetOver + 1}.`);
        } else {
          setError(err.message);
        }
      } else {
        setError(err instanceof Error ? err.message : 'Prediction failed');
      }
    } finally {
      setPredicting(false);
    }
  };

  return (
    <section className="prediction-card" aria-labelledby="prediction-title">
      <div className="card-heading-row">
        <h2 id="prediction-title">Predict Next Over</h2>
        <span className={`status-pill ${isTargetOutOfBounds ? 'locked' : existingPrediction ? 'placed' : 'open'}`}>
          {isTargetOutOfBounds ? 'Innings ending' : existingPrediction ? 'Pick locked' : 'Open'}
        </span>
      </div>

      <div className="prediction-info">
        <div className="info-item">
          <span className="info-label">Target Over</span>
          <span className="info-value">
            {isTargetOutOfBounds ? 'Next Innings' : `Over ${targetOver + 1}`}
          </span>
        </div>
        <div className="info-item">
          <span className="info-label">Innings</span>
          <span className="info-value">Innings {currentInnings}</span>
        </div>
        <div className="info-item">
          <span className="info-label">Your Pick</span>
          <span className="info-value">
            {existingPrediction ? existingPrediction.bucket : 'None yet'}
          </span>
        </div>
      </div>

      <div className="bucket-options" role="radiogroup" aria-label="Run buckets">
        {BUCKETS.map((bucket) => {
          const isSelected = existingPrediction?.bucket === bucket;
          return (
            <button
              key={bucket}
              className={`bucket-btn ${isSelected ? 'selected' : ''}`}
              onClick={() => handlePredict(bucket)}
              disabled={isTargetOutOfBounds || predicting || Boolean(existingPrediction)}
              role="radio"
              aria-checked={isSelected}
            >
              <span className="bucket-label">{bucket} runs</span>
              <span className="bucket-desc">{getBucketDescription(bucket)}</span>
            </button>
          );
        })}
      </div>

      {!isAuthenticated && (
        <div className="inline-auth-prompt">
          <span>Sign in to lock in your prediction and climb the leaderboard.</span>
          <button type="button" onClick={onRequireAuth} className="btn btn-primary btn-sm">
            Sign in
          </button>
        </div>
      )}

      {successMsg && <div className="prediction-success" role="status">{successMsg}</div>}
      {error && <div className="prediction-error" role="alert">{error}</div>}

      <div className="prediction-hint">
        Exact bucket: <strong>10 pts</strong> · Adjacent bucket: <strong>3 pts</strong> · Miss: 0 pts.
        Scored automatically when the over ends.
      </div>
    </section>
  );
}

function getBucketDescription(bucket: Bucket): string {
  switch (bucket) {
    case '0-5': return 'Tight over';
    case '6-10': return 'Steady scoring';
    case '11+': return 'Big over';
  }
}
