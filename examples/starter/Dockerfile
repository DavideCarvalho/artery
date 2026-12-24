# Builds the app with Blood, then copies the program, public/ and messages/ into a small image.
#
#   docker build -t starter .
#   docker run -p 3333:3333 -e ORIGIN=https://app.example -v starter-data:/data starter

FROM debian:trixie-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates clang curl git libc6-dev lld
RUN curl -fsSL -o /tmp/blood-install.sh https://raw.githubusercontent.com/anomalyco/blood/v0.0.22/tools/install/install.sh \
    && sh /tmp/blood-install.sh --version 0.0.22
ENV PATH=/root/.blood/bin:$PATH
WORKDIR /src
COPY . .
RUN blood pkg fetch && blood build starter.main --release -o /out/server \
    # Files kept private to you would not be readable by the user below.
    && chmod -R a+rX public account-pages messages

FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --no-create-home app
WORKDIR /app
COPY --from=build /out/server /app/server
COPY --from=build /src/public /app/public
COPY --from=build /src/account-pages /app/account-pages
COPY --from=build /src/messages /app/messages
# Listen on every address of the container, or nothing outside it could reach the app.
ENV PUBLIC=yes
# sqlite-begin
# The database is one file. Mount a volume on /data, or it goes with the container.
RUN mkdir /data && chown app /data
VOLUME /data
ENV DATABASE=/data/app.db
# sqlite-end
USER app
EXPOSE 3333
# The app finishes the requests it has, then exits.
STOPSIGNAL SIGTERM
CMD ["/app/server"]
