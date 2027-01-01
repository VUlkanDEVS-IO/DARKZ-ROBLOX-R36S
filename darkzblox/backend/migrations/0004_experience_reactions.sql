-- One durable reaction per account and experience. A user may change or remove their vote.
CREATE TABLE IF NOT EXISTS experience_reactions (
  experience_slug TEXT NOT NULL,
  user_id TEXT NOT NULL,
  reaction TEXT NOT NULL CHECK (reaction IN ('like','dislike')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (experience_slug,user_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_experience_reactions_slug_reaction ON experience_reactions(experience_slug,reaction);
