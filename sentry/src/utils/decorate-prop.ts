export type Cleanup = () => void;

function decorateProp<T extends object, K extends keyof T>(
  obj: T,
  propKey: K,
  decorator: (oldPropVal: T[K]) => T[K],
): Cleanup {
  const oldPropVal = obj[propKey];
  const propVal = decorator(oldPropVal);
  obj[propKey] = propVal;
  return () => {
    if (obj[propKey] === propVal) obj[propKey] = oldPropVal;
  };
}

export default decorateProp;
