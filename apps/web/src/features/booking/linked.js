import { C } from "../../shared/ui.js";
import { likenessReady, prepareLikeness } from "../../shared/likeness.js";
import { linkedSections } from "./recommend.js";
// 함께 볼 곳. 장소를 견줄 준비가 안 됐으면 비워 두고, 나눠서 준비한 뒤에 보여 준다. 그동안 화면은 멈추지 않는다.
export class Linked extends C {
  componentDidMount() {
    this.alive = true;
    this.wait();
  }
  componentDidUpdate() {
    this.wait();
  }
  componentWillUnmount() {
    this.alive = false;
  }
  wait() {
    const { items } = this.props;
    if (likenessReady(items) || this.waiting === items) return;
    this.waiting = items;
    prepareLikeness(items).then(() => {
      if (this.waiting === items) this.waiting = null;
      // 기다리는 동안 목록이 바뀌었으면 다시 그린 뒤 새 목록을 기다린다.
      if (this.alive) this.forceUpdate();
    });
  }
  render() {
    const { base, items, prefs, show } = this.props;
    return likenessReady(items) ? show(linkedSections(base, items, prefs)) : null;
  }
}
