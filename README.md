# 🚀 Voltaire DRep Campaign Platform 🚀

## Description

The DRep Campaign platform was funded by Intersect MBO and originally developed by the Lido Nation team.
The platform is a web3/web2 system that allows DReps to create a profile to facilitate their campaigns,
communicate with prospective and current delegators, and showcase their onchain and off chain activities.

## Table of content:

- [Introduction](#introduction)
- [Prerequisites](#prerequisites)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Running locally](#running-locally)
- [Running using docker compose](#running-using-docker-compose)
- [Deploying](#deploying)

## Introduction

This document serves as a comprehensive guide for setting up the full stack of our application, which includes the backend, frontend, and database components.

## Prerequisites

- Node **26.13.1 LTS** and pnpm **12.21.0** for local commands (`npm install -g pnpm@12.21.0`; each package pins it in `packageManager`). Install each package from its checked-in lockfile with `pnpm install --frozen-lockfile`. Tests run on Vitest (`pnpm test`).
- Release 2 dependency status, strict lint patterns and pre-deployment scheduler conversion: [upgrade notes](docs/dependency-upgrades-2.0.md).

- Docker installed - [Download link](https://docs.docker.com/engine/install/).

## Deploying

On `dev` and `main` pushes, GitLab builds the web stack (frontend, API, and queue) and deploys it to Preview only when web inputs change and `DEPLOY_WEBSITE=true`. [CMS deployment](cms/README.md#pipeline-deployment) is gated separately. Changes to shared build or deploy inputs can run both. Each stack's checks also run only when its inputs change; a `.gitlab-ci.yml`-only edit runs the checks but builds and deploys nothing.

To ship without a new code change, choose `main` in GitLab’s **New pipeline** screen and set `FORCE_DEPLOY_WEBSITE=true` for web or `FORCE_DEPLOY_PAYLOAD=true` for CMS (or both). This rebuilds and deploys the selected stack to Preview even if its automatic deploy flag is off. After Preview succeeds, run the matching manual production job: `production` for web or `payload-production` for CMS.

## Tech stack:

**Server:** [Node](https://nodejs.org/en/about/), [Nest.js](https://nestjs.com/)

**Database:** [PostgreSQL](https://www.postgresql.org/)

**Frontend:** [Next.js](https://nextjs.org/)

**Container:** [Docker](https://docs.docker.com/get-started/)

### API Backend

The api backend is powered by nest.js, A progressive Node.js framework for building efficient, reliable and scalable server-side applications.

### Database

For data persistence, we utilize PostgreSQL, known for its robustness, scalability, and reliability. This choice ensures that our application's data layer is secure, efficient, and capable of handling growth.

### Frontend

The frontend is developed with Next.js, a React framework that allows for server-side rendering and static site generation. This choice enables us to create fast, SEO-friendly web pages that integrate seamlessly with our Nest.js backend.

The instructions that follow will guide you through setting up each component of our application stack, ensuring a cohesive development and deployment process.

## Getting started

Before you begin setting up the application, you'll need to clone the repository from GitHub to get a local copy of the code. Follow these steps to clone the repository and start setting up the application components:

1. **Clone the Repository:**

   - Open a terminal on your computer.
   - Navigate to the directory where you want to store the project.
   - Run the following command to clone the repository:
     ```
     git clone https://github.com/lidonation/www.1694.io.git
     ```

2. **Navigate to the Project Directory:**
   - After cloning, change into the project's root directory:
     ```
     cd www.1694.io
     ```
     This directory contains all the files you need to set up the application, including the Docker Compose files and the separate directories for the backend and frontend components.

By cloning the repository, you ensure that you have the latest version of the code and all the necessary files to get started with the application setup.

## Running locally

The app, all of it's dependencies including dev server with hot module reloading all run in docker environments. The only dependency you need on your machine is the docker engine.
Follow these steps:

### Backend setup

1. From the root, run `make backend-install`

### Database configuration

1. **Nothing to do**: the app's PostgreSQL instance is already configured in the docker-compose file. Chain data comes from the Cardano gateway, not a local db-sync.

### Frontend setup

1.  From the root, run `make frontend-install`

### Running the application

**The Next.js server, nest.js backend, cardano node, and postgres databases** are automatically started when you run `make up.`
This shortcut runs `docker-compose up -d`. To view the Next.js server during development you can follow the logs from the **frontend** container
or run `make logs`.

### Accessing the application:**

- With all services running, your application components should be accessible at the following URLs:
  - **Backend:** `http://localhost:8000` – mostly called by Next.js server-side code; not much to see, as it is just an API.
  - **Frontend:** `http://localhost:3000` – the Next.js application.
  - **Queue backend:** `http://localhost:9999` – the BullMQ worker service, including its Bull Board dashboard.
  - **Adminer:** `http://localhost:8080` – a database UI, useful for inspecting the schema.
  - **Database:** not served over HTTP; Postgres is mapped to port `5432` on your host machine, as specified in `docker-compose.yaml`.

### Overview of services in docker compose:

- **Backend service:** runs the Nest.js API on port `8000` and connects to the PostgreSQL database. It answers requests and runs no scheduled work.

- **Queue backend service:** runs [every recurring job](docs/recurring-jobs.md) with BullMQ on port `9999`, backed by Redis.

- **Database service:** runs PostgreSQL, mapped to port `5432` on the host machine.

- **Redis service:** backs the job queues, mapped to port `6379`.

- **Frontend service:** serves the Next.js application on port `3000`, calling the Nest.js backend for content and data.

## Project documentation

- [Services and background work](docs/architecture/services.md) — what each service does and where work runs
- [Recurring jobs](docs/recurring-jobs.md) — every job, its schedule and what to do when it fails
- [CONTRIBUTING.md](./CONTRIBUTING.md) — how to submit a change
- [GOVERNANCE.md](./GOVERNANCE.md) — roles, decision making, releases
- [MAINTAINERS.md](./MAINTAINERS.md) — who maintains the project
- [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) — expected conduct
- [SECURITY.md](./SECURITY.md) — how to report a vulnerability privately
- [SUPPORT.md](./SUPPORT.md) — where to ask for help
- [CHANGELOG.md](./CHANGELOG.md) — release history

## License

Licensed under the Apache License, Version 2.0. See [LICENSE](./LICENSE).
