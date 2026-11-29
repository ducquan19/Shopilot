CREATE TABLE orders (
    id INT PRIMARY KEY,
    status VARCHAR(32),
    amount VARCHAR(32)
);
INSERT INTO orders (id, status, amount) VALUES
    (1, 'Completed', '289k'),
    (2, 'Cancelled', '50.000');
