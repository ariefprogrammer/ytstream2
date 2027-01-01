ALTER TABLE videos
    ADD COLUMN status ENUM('pending','processing','ready','failed') NOT NULL DEFAULT 'pending',
    ADD COLUMN ready_path VARCHAR(500) NULL;