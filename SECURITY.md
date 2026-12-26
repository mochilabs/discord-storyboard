# Security

Please report a vulnerability privately, through **Security → Report a vulnerability** on this repository, and not in a public issue. 취약점은 공개 이슈 대신 저장소의 **Security → Report a vulnerability**로 알려 주세요.

What matters most here:

- Code in a screen or an imported `.dstory` file that reaches files, the network, another project or the server.
- A website that can read or change projects through an editor running on `localhost`.
- The server fetching a picture from a private address.

With `STORYBOARD_OPEN=1` everyone who knows the address can change the projects. That is what the setting does, and not a vulnerability.

Only the newest version on `main` gets fixes.
