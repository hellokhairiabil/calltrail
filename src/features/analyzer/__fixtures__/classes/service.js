import { Repo } from './repo.js';

export class Service {
  constructor(repo) {
    this.repo = repo;
    this.init();
  }

  init() {}

  fetch(id) {
    return this.repo.find(id);
  }

  save(x) {
    this.validate(x);
    return x;
  }

  validate(x) {
    return Boolean(x);
  }
}

export class Plain {}

export function build() {
  const repo = new Repo();
  const svc = new Service(repo);
  repo.find(1);
  svc.save({});
  new Plain();
  return svc;
}
