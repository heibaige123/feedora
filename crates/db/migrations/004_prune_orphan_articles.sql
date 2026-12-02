DELETE FROM articles
 WHERE NOT EXISTS (SELECT 1 FROM feed_entries fe WHERE fe.article_id = articles.id);
