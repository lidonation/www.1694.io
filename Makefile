.PHONY: backend-install
backend-install:
	docker-compose run --rm backend pnpm install

.PHONY: queue-backend-install
queue-backend-install:
	docker-compose run --rm queue-backend pnpm install

.PHONY: frontend-install
frontend-install:
	docker-compose run --rm frontend pnpm install

.PHONY: restart
restart:
	make down
	make up

.PHONY: restart-new
restart-new:
	make down
	docker-compose up --build

.PHONY: up
up:
	docker-compose up -d

.PHONY: down
down:
	docker-compose down

.PHONY: status
status:
	docker-compose ps

.PHONY: migrate
migrate:
	docker-compose exec backend pnpm run migrate:up

.PHONY: migrate-revert
migrate-revert:
	docker-compose exec backend pnpm run migrate:down

.PHONY: watch
watch:
	docker-compose up -d && docker-compose exec frontend pnpm run dev

.PHONY: build
build:
	docker-compose exec frontend pnpm run build

.PHONY: sh-backend
sh-backend:
	docker-compose exec backend sh

.PHONY: sh-queue
sh-queue:
	docker-compose exec queue-backend sh

generate-migration:
	@if [ -z "$(MIGRATION_NAME)" ]; then \
		echo "Error: MIGRATION_NAME is required. Usage: make generate-migration MIGRATION_NAME=YourMigrationName"; \
		exit 1; \
	fi
	docker-compose exec backend pnpm run typeorm migration:generate -d ./src/typeorm.config.ts ./src/migrations/$(MIGRATION_NAME)

.PHONY: sh-cardano
sh-cardano:
	docker-compose exec cardano-node sh

.PHONY: sh-frontend
sh-frontend:
	docker-compose exec frontend sh

.PHONY: test-backend
test-backend:
	docker-compose exec backend pnpm run test

.PHONY test-backend-e2e:
test-backend-e2e:
	docker-compose exec backend pnpm run test:e2e

.PHONY: frontend-clean
frontend-clean:
	rm -rf frontend/node_modules 2>/dev/null || true
	docker-compose exec frontend pnpm store prune

.PHONY: rm
rm:
	docker-compose down -v

.PHONY: logs
logs:
	docker-compose logs -f

.PHONY: logs-frontend
logs-frontend:
	docker-compose logs -f frontend

.PHONY: logs-backend
logs-backend:
	docker-compose logs -f backend

.PHONY: logs-queue
logs-queue:
	docker-compose logs -f queue-backend

.PHONY: image-build-frontend
image-build-frontend:
	docker build \
	-f ./frontend/Dockerfile.dev \
	-t frontend \
	./frontend/.

.PHONY: image-build-backend
image-build-backend:
	docker build \
	-f ./backend/Dockerfile.dev \
	-t backend \
	./backend/.

.PHONY: db-stats
db-stats:
	@echo "📊 App database statistics:"
	@docker exec -it voltaire_db psql -U voltaire -d 1694 -c "SELECT 'drep profiles' AS table_name, COUNT(*) AS count FROM drep UNION ALL SELECT 'signatures', COUNT(*) FROM signature UNION ALL SELECT 'entities', COUNT(*) FROM entities UNION ALL SELECT 'funding cycles', COUNT(*) FROM funding_cycles ORDER BY table_name;"
	@docker exec -it voltaire_db psql -U voltaire -d 1694 -c "SELECT group_slug, cycle_slug, last_success_at, last_error, frozen_at FROM budget_upstream_source ORDER BY group_slug, cycle_slug;"
