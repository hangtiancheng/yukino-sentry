import { MAX_BREADCRUMBS } from "../constants";

export class BoundedList<T> {
  public capacity: number;
  private items: T[] = [];

  constructor(capacity = MAX_BREADCRUMBS) {
    this.capacity = capacity;
  }

  push(item: T): void {
    this.items.push(item);
    if (this.items.length > this.capacity) {
      this.items.splice(0, this.items.length - this.capacity);
    }
  }

  dump(): T[] {
    return [...this.items];
  }

  clear(): void {
    this.items = [];
  }
}
