CREATE TABLE efficiency_strategy_task_cost (
    task_id BIGINT NOT NULL PRIMARY KEY,
    snapshot TEXT NOT NULL,
    CONSTRAINT fk_strategy_cost_task FOREIGN KEY (task_id) REFERENCES efficiency_optimization_task(id)
);
