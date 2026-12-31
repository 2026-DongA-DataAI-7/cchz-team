import { latest } from "../shared/latest.js";
import { h, C, api } from "../shared/ui.js";
export class Tickets extends C {
  state = { tickets: [], loading: true };
  componentDidMount() {
    this.load();
  }
  asks = latest();
  componentWillUnmount() {
    this.asks();
  }
  async load() {
    const current = this.asks();
    try {
      const { tickets } = await api("inbox");
      if (current()) this.setState({ tickets, loading:false, error:"" }, () => this.focusTicket());
    } catch (e) {
      if (current()) this.setState({ error: e.message, loading:false });
    }
  }
  componentDidUpdate(prev) { if(prev.ticketId !== this.props.ticketId) this.focusTicket(); }
  focusTicket() { if(this.props.ticketId) document.getElementById("ticket-"+this.props.ticketId)?.scrollIntoView({block:"center"}); }
  async send(e) {
    e.preventDefault();
    const form = e.target;
    try {
      await api("inbox", Object.fromEntries(new FormData(form)));
      form.reset();
      this.setState({ error: "" });
      await this.load();
    } catch (e) {
      this.setState({ error: e.message });
    }
  }
  render() {
    const { tickets, error, loading } = this.state;
    return h(
      "section",
      { className: "supportTickets43" },
      h(
        "form",
        { key: "inquiry", className: "editor", onSubmit: (e) => this.send(e) },
        h(
          "select",
          { name: "type" },
          h("option", { value: "서비스 문의" }, "서비스 문의"),
          h("option", { value: "정보 수정" }, "정보 수정"),
        ),
        h("textarea", {
          name: "text",
          required: true,
          maxLength: 800,
          placeholder:
            "장소 이름과 문의 내용을 입력하세요. 개인정보는 적지 마세요.",
        }),
        h("button", { className: "btn primary" }, "문의 등록"),
      ),
      h("h3", null, "문의 내역"),
      error && h("p", { role: "alert" }, error),
      !loading && !error && !tickets.length && h("p", {className:"quiet"}, "해당 내역이 없습니다."),
      ...tickets.map((t) =>
        h(
          "div",
          { key: t.id, id: "ticket-" + t.id, className: "review" + (t.id === this.props.ticketId ? " ticketTarget43" : "") },
          h("strong", null, t.answer ? "답변 완료" : "접수"),
          h("p", { translate: "no" }, t.text),
          t.answer && h("blockquote", { translate: "no" }, t.answer),
        ),
      ),
    );
  }
}
