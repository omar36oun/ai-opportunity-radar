// Drizzle ORM PostgreSQL Schema for AI Product Hunter Radar (Super 4X)
export const productEntitiesTableSpec = {
  tableName: 'product_entities',
  columns: {
    id: 'text primary key',
    title: 'text not null',
    titleAr: 'text',
    normalizedTitle: 'text not null',
    canonicalUrl: 'text',
    domain: 'text',
    mode: 'text not null',
    season: 'text not null',
    sourceCount: 'integer default 1',
    signalVelocity: 'integer default 0',
    crossSourceConfidence: 'integer default 64',
    imageUrl: 'text',
    imageVerified: 'boolean default false',
    detectedPrice: 'numeric',
    currency: 'text',
    priceStatus: 'text default Unverified',
    firstSeen: 'timestamp',
    lastSeen: 'timestamp',
    sourcesJson: 'jsonb',
    evidenceJson: 'jsonb',
    sixFactorScoresJson: 'jsonb'
  }
};
