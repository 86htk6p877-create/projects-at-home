// Replace Ring's HTTP transport before the CLI imports it.
const http = require("undici");
http.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    const reject = () => Response.json(
        { error: "invalid_grant", detail: "DUMMY_PRIVATE" }, { status: 400 }
    );
    if (process.env.REJECT) return reject();
    if (body.grant_type === "password") {
        if (body.password !== " secretDummy " || body.username !== "fake@example.invalid") return reject();
        if (!options.headers["2fa-code"]) return Response.json({}, { status: 412 });
        if (options.headers["2fa-code"] !== "345678") return reject();
    } else if (body.refresh_token !== "tokenDummy1") {
        return reject();
    }
    return Response.json({
        refresh_token: body.password ? "tokenDummy1" : "tokenDummy2",
        access_token: "DUMMY_PRIVATE",
        expires_in: 3600
    });
};
