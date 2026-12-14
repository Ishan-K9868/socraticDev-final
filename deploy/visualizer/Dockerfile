FROM python:3.12-slim
RUN --mount=type=bind,target=/src --mount=type=secret,id=ca,target=/run/secrets/ca,mode=0444 \
    if [ -f /run/secrets/ca ]; then export SSL_CERT_FILE=/run/secrets/ca; else export SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt; fi && \
    sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources && \
    apt-get -o Acquire::https::CaInfo="$SSL_CERT_FILE" update && \
    apt-get -o Acquire::https::CaInfo="$SSL_CERT_FILE" install -y --no-install-recommends openjdk-21-jdk-headless g++ gdb && \
    rm -rf /var/lib/apt/lists/* /usr/lib/jvm/*/jmods /usr/share/man/* && \
    mkdir /ipc /runner && chown 65534:65534 /ipc && cd /runner && \
    cp /src/*.py /src/Trace.java . && javac Trace.java && chmod 644 *.py *.class
USER 65534:65534
CMD ["python", "-IB", "/runner/server.py"]
