export type Bucket = '0-5' | '6-10' | '11+';

export function bucketOf(runs: number): Bucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function pointsFor(prediction: Bucket, actual: Bucket): number {
  if (prediction === actual) return 10;

  // Adjacent buckets
  const adjacent: Record<Bucket, Bucket[]> = {
    '0-5': ['6-10'],
    '6-10': ['0-5', '11+'],
    '11+': ['6-10'],
  };

  if (adjacent[prediction].includes(actual)) return 3;

  return 0;
}

export function isValidBucket(bucket: string): bucket is Bucket {
  return ['0-5', '6-10', '11+'].includes(bucket);
}