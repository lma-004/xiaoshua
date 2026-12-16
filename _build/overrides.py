# -*- coding: utf-8 -*-
"""人工精修：整段覆盖（TEXT_FIX2）与按序号替换代码块（FENCE_FIX）"""

TEXT_FIX2 = {
    (2016, 9, 'stem'): """在有 n(n > 1000) 个元素的升序数组 A 中查找关键字 x。查找算法的伪代码如下所示。

```c
k = 0;
while (k < n && A[k] < x) k = k + 3;
if (k < n && A[k] == x) 查找成功;
else if (k-1 < n && A[k-1] == x) 查找成功;
else if (k-2 < n && A[k-2] == x) 查找成功;
else 查找失败;
```

本算法与折半查找算法相比，有可能具有更少比较次数的情形是""",

    (2017, 42, 'stem'): """使用 Prim（普里姆）算法求带权连通图的最小（代价）生成树（MST）。请回答下列问题。

（1）对下列图 G，从顶点 A 开始求 G 的 MST，依次给出按算法选出的边。

（2）图 G 的 MST 是唯一的吗？

（3）对任意的带权连通图，满足什么条件时，其 MST 是唯一的？""",

    (2017, 46, 'stem'): """某进程中有 3 个并发执行的线程 thread1、thread2 和 thread3，其伪代码如下所示。

```c
// 复数的结构类型定义
typedef struct {
    float a;
    float b;
} cnum;

cnum x, y, z;                       // 全局变量

// 计算两个复数之和
cnum add(cnum p, cnum q) {
    cnum s;
    s.a = p.a + q.a;
    s.b = p.b + q.b;
    return s;
}
```

```c
/* thread1 */               /* thread2 */               /* thread3 */
cnum w;                     cnum w;                     cnum w;
w = add(x, y);              w = add(y, z);              w.a = 1; w.b = 1;
                                                        z = add(z, w);
                                                        y = add(y, w);
……                          ……                          ……
```

请添加必要的信号量和 P、V（或 wait()、signal()）操作，要求确保线程互斥访问临界资源，并且最大程度地并发执行。""",

    (2019, 41, 'stem'): """设线性表 L = (a₁, a₂, a₃, …, aₙ₋₂, aₙ₋₁, aₙ) 采用带头结点的单链表保存，链表中的结点定义如下：

```c
typedef struct node {
    int data;
    struct node *next;
} NODE;
```

请设计一个空间复杂度为 O(1) 且时间上尽可能高效的算法，重新排列 L 中的各结点，得到线性表 L′ = (a₁, aₙ, a₂, aₙ₋₁, a₃, aₙ₋₂, …)。要求：

（1）给出算法的基本设计思想。

（2）根据设计思想，采用 C 或 C++ 语言描述算法，关键之处给出注释。

（3）说明你所设计的算法的时间复杂度。""",

    (2021, 42, 'stem'): """已知某排序算法如下：

```c
void cmpCountSort(int a[], int b[], int n) {
    int i, j, *count;
    count = (int *)malloc(sizeof(int) * n);        // C++：count = new int[n];
    for (i = 0; i < n; i++) count[i] = 0;
    for (i = 0; i < n - 1; i++)
        for (j = i + 1; j < n; j++)
            if (a[i] < a[j]) count[j]++;
            else count[i]++;
    for (i = 0; i < n; i++) b[count[i]] = a[i];
    free(count);                                  // C++：delete count;
}
```

请回答下列问题。

（1）若有 `int a[] = {25, -10, 25, 10, 11, 19}, b[6];`，则调用 cmpCountSort(a, b, 6) 后数组 b 中的内容是什么？

（2）若 a 中含有 n 个元素，则算法执行过程中，元素之间的比较次数是多少？

（3）该算法是稳定的吗？若是，则阐述理由；否则，修改为稳定排序算法。""",

    (2019, 45, 'stem'): """已知 f(n) = n! = n × (n − 1) × (n − 2) × … × 2 × 1，计算 f(n) 的 C 语言函数 f1 的源程序（阴影部分）及其在 32 位计算机 M 上的部分机器级代码如下：

```c
int f1(int n) {
    ……
    if (n > 1)
        return n * f1(n - 1);
    else
        return 1;
}
```

| 行号 | 虚拟地址 | 机器指令 | 汇编指令 |
| --- | --- | --- | --- |
| 1 | 0040 1000H | 55 | push ebp |
| … | … | … | … |
| 11 | 0040 1018H | 83 7D 08 01 | cmp dword ptr [ebp+8], 1 |
| 12 | 0040 101CH | 7E 17 | jle f1+35H (0040 1035H) |
| 13 | 0040 101EH | 8B 45 08 | mov eax, dword ptr [ebp+8] |
| 14 | 0040 1021H | 83 E8 01 | sub eax, 1 |
| 15 | 0040 1024H | 50 | push eax |
| 16 | 0040 1025H | E8 D6 FF FF FF | call f1 (0040 1000H) |
| 19 | 0040 1030H | 0F AF C1 | imul eax, ecx |
| 20 | 0040 1033H | EB 05 | jmp f1+3AH (0040 103AH) |
| 21 | 0040 1035H | B8 01 00 00 00 | mov eax, 1 |
| … | … | … | … |
| 26 | 0040 103BH | 3B EC | cmp ebp, esp |
| … | … | … | … |
| 30 | 0040 104AH | C3 | ret |

其中，机器级代码行包括行号、虚拟地址、机器指令和汇编指令，计算机 M 按字节编址，int 型数据占 32 位。请回答下列问题。

（1）计算 f(10) 需要调用函数 f1 多少次？执行哪条指令会递归调用 f1？

（2）上述代码中，哪条指令是条件转移指令？哪几条指令一定会使程序跳转执行？

（3）根据第 16 行的 call 指令，第 17 行指令的虚拟地址应是多少？已知第 16 行的 call 指令采用相对寻址方式，该指令中的偏移量应是多少（给出计算过程）？已知第 16 行的 call 指令的后 4 字节为偏移量，M 是采用大端方式还是采用小端方式？

（4）f(13) = 6227020800，但 f1(13) 的返回值为 1932053504，为什么两者不相等？要使 f1(13) 能返回正确的结果，应如何修改 f1 的源程序？

（5）第 19 行的 imul 指令（带符号整数乘）的功能是 R[eax] ← R[eax] × R[ecx]，当乘法器输出的高、低 32 位乘积之间满足什么条件时，溢出标志 OF = 1？要使 CPU 在发生溢出时转异常处理，编译器应在 imul 指令后加一条什么指令？""",

    (2010, 42, 'answerText'): """（1）算法的基本设计思想：

可以将这个问题看作是把数组 ab 转换成数组 ba（a 代表数组的前 p 个元素，b 代表数组中余下的 n-p 个元素）：先将 a 逆置得到 a⁻¹b，再将 b 逆置得到 a⁻¹b⁻¹，最后将整个 a⁻¹b⁻¹ 逆置得到 (a⁻¹b⁻¹)⁻¹ = ba。设 Reverse 函数执行将数组元素逆置的操作，对 abcdefgh 向左循环移动 3（p = 3）个位置的过程如下：

Reverse(0, p-1) 得到 cbadefgh；

Reverse(p, n-1) 得到 cbahgfed；

Reverse(0, n-1) 得到 defghabc。

注：Reverse 中两个参数分别表示数组中待转换元素的始末位置。

（2）使用 C 语言描述算法如下：

```c
void Reverse(int R[], int from, int to) {
    int i, temp;
    for (i = 0; i < (to - from + 1) / 2; i++) {
        temp = R[from + i];
        R[from + i] = R[to - i];
        R[to - i] = temp;
    }
} // Reverse

void Converse(int R[], int n, int p) {
    Reverse(R, 0, p - 1);
    Reverse(R, p, n - 1);
    Reverse(R, 0, n - 1);
}
```

（3）上述算法中三个 Reverse 函数的时间复杂度分别为 O(p/2)、O((n-p)/2) 和 O(n/2)，故所设计算法的时间复杂度为 O(n)，空间复杂度为 O(1)。

另解：借助辅助数组实现。创建大小为 p 的辅助数组 S，将 R 中前 p 个整数依次暂存在 S 中，同时将 R 中后 n-p 个整数左移，然后将 S 中暂存的 p 个数依次放回 R 的后续单元。时间复杂度为 O(n)，空间复杂度为 O(p)。""",

    (2021, 45, 'stem'): """下表给出了整型信号量 S 的 wait() 和 signal() 操作的功能描述，以及采用开/关中断指令实现信号量操作互斥的两种方法。

方法 1：

```c
Semaphore S;
wait(S) {
    关中断;
    while (S <= 0);         // 忙等
    S = S - 1;
    开中断;
}
signal(S) {
    关中断;
    S = S + 1;
    开中断;
}
```

方法 2：

```c
Semaphore S;
wait(S) {
    关中断;
    while (S <= 0) { 开中断; 关中断; }   // 忙等期间允许中断
    S = S - 1;
    开中断;
}
signal(S) {
    关中断;
    S = S + 1;
    开中断;
}
```

请回答下列问题。

（1）为什么在 wait() 和 signal() 操作中对信号量 S 的访问必须互相排斥执行？

（2）分别说明方法 1 和方法 2 是否正确。若不正确，请说明理由。

（3）用户程序能否使用开/关中断指令实现临界区互斥？为什么？""",

    (2011, 47, 'stem'): """某主机的 MAC 地址为 00-15-C5-C1-5E-28，IP 地址为 10.2.128.100（私有地址）。题 47-a 图是网络拓扑，题 47-b 图是该主机进行 Web 请求的 1 个以太网数据帧前 80 字节的十六进制内容（ASCII 码内容从略）。

```text
偏移   十六进制内容（16 字节 / 行）
0000   00 21 27 21 51 ee 00 15 c5 c1 5e 28 08 00 45 00
0010   01 ef 11 3b 40 00 80 06 ba 9d 0a 02 80 64 40 aa
0020   62 20 04 ff 00 50 e0 e2 00 fa 7b f9 f8 05 50 18
0030   fa f0 1a c4 00 00 47 45 54 20 2f 72 66 63 2e 68
0040   74 6d 6c 20 48 54 54 50 2f 31 2e 31 0d 0a 41 63
```

请参考图中的数据回答以下问题。

（1）Web 服务器的 IP 地址是什么？该主机的默认网关的 MAC 地址是什么？

（2）该主机在构造题 47-b 图的数据帧时，使用什么协议确定目的 MAC 地址？封装该协议请求报文的以太网帧的目的 MAC 地址是什么？

（3）假设 HTTP/1.1 协议以持续的非流水线方式工作，一次请求-响应时间为 RTT，rfc.html 页面引用了 5 个 JPEG 小图像，则从发出题 47-b 图中的 Web 请求开始到浏览器收到全部内容为止，需要多少个 RTT？

（4）该帧所封装的 IP 分组经过路由器 R 转发时，需修改 IP 分组头中的哪些字段？

注：以太网数据帧结构和 IP 分组头结构分别如题 47-c 图、题 47-d 图所示。

| 6B | 6B | 2B | 46~1500B | 4B |
| --- | --- | --- | --- | --- |
| 目的 MAC 地址 | 源 MAC 地址 | 类型 | 数据 | CRC |""",

    (2017, 1, 'stem'): """下列函数的时间复杂度是

```c
int func(int n) {
    int i = 0, sum = 0;
    while (sum < n) sum += ++i;
    return i;
}
```""",

    (2011, 43, 'stem'): """假定在一个 8 位字长的计算机中运行如下类 C 程序段：

```c
unsigned int x = 134;
unsigned int y = 246;
int m = x;
int n = y;
unsigned int z1 = x - y;
unsigned int z2 = x + y;
int k1 = m - n;
int k2 = m + n;
```

若编译器编译时将 8 个 8 位寄存器 R1~R8 分别分配给变量 x、y、m、n、z1、z2、k1 和 k2。请回答下列问题。（提示：带符号整数用补码表示）

（1）执行上述程序段后，寄存器 R1、R5 和 R6 的内容分别是什么？（用十六进制表示）

（2）执行上述程序段后，变量 m 和 k1 的值分别是多少？（用十进制表示）

（3）上述程序段涉及带符号整数加/减、无符号整数加/减运算，这四种运算能否利用同一个加法器辅助电路实现？简述理由。

（4）计算机内部如何判断带符号整数加/减运算的结果是否发生溢出？上述程序段中，哪些带符号整数运算语句的执行结果会发生溢出？""",
}

FENCE_FIX = {
    (2016, 43, 'answerText', 0): """int setPartition(int a[], int n) {
    int pivotkey, low = 0, low0 = 0, high = n - 1, high0 = n - 1;
    int flag = 1, k = n / 2, i, s1 = 0, s2 = 0;
    while (flag) {
        pivotkey = a[low];                                   // 选择枢轴
        while (low < high) {                                 // 基于枢轴对数据进行划分
            while (low < high && a[high] >= pivotkey) --high;
            if (low != high) a[low] = a[high];
            while (low < high && a[low] <= pivotkey) ++low;
            if (low != high) a[high] = a[low];
        }                                                    // end of while(low < high)
        a[low] = pivotkey;
        if (low == k - 1)                                    // 枢轴是第 n/2 小元素，划分成功
            flag = 0;
        else {                                               // 否则继续划分
            if (low < k - 1) { low0 = ++low; high = high0; }
            else { high0 = --high; low = low0; }
        }
    }
    for (i = 0; i < k; i++) s1 += a[i];
    for (i = k; i < n; i++) s2 += a[i];
    return s2 - s1;
}""",

    (2013, 41, 'answerText', 1): """int Majority1(int A[], int n) {                // 采用计数排序思想，时间 O(n)、空间 O(n)
    int k, *p, max = 0;
    p = (int *)malloc(sizeof(int) * n);        // 申请辅助计数数组
    for (k = 0; k < n; k++) p[k] = 0;          // 计数数组清 0
    for (k = 0; k < n; k++) {
        p[A[k]]++;                             // 计数器 +1
        if (p[A[k]] > p[max]) max = A[k];      // 记录出现次数最多的元素
    }
    if (p[max] > n / 2) return max;
    else return -1;
}""",

    (2014, 47, 'answerText', 0): """semaphore mutex1 = 1;      // 控制一个消费者进程在一个周期（10 次）内对缓冲区的使用
semaphore mutex2 = 1;      // 控制进程单次互斥地访问缓冲区
semaphore empty = n;       // 缓冲区的空位数
semaphore full = 0;        // 缓冲区中的产品数

producer() {
    while (1) {
        生产一个产品;
        P(empty);          // 判断缓冲区是否有空位
        P(mutex2);         // 互斥访问缓冲区
        把产品放入缓冲区;
        V(mutex2);
        V(full);           // 产品数加 1
    }
}

consumer() {
    while (1) {
        P(mutex1);         // 一个周期内连续取 10 次
        for (int i = 0; i < 10; i++) {
            P(full);       // 判断缓冲区是否有产品
            P(mutex2);     // 互斥访问缓冲区
            从缓冲区取出一件产品;
            V(mutex2);
            V(empty);      // 空位数加 1
            消费这件产品;
        }
        V(mutex1);
    }
}""",

    (2011, 44, 'answerText', 1): """semaphore seats = 10;          // 座位资源信号量，初值 10
semaphore mutex = 1;           // 取号机互斥信号量
semaphore haveCustom = 0;      // 顾客与营业员同步：无顾客时营业员休息

process 顾客i {
    P(seats);                  // 等空位
    P(mutex);                  // 申请使用取号机
    从取号机上取号;
    V(mutex);                  // 取号完毕
    V(haveCustom);             // 通知营业员有新顾客到来
    等待营业员叫号;
    V(seats);                  // 离开座位接受服务
}

process 营业员 {
    while (TRUE) {
        P(haveCustom);         // 没有顾客则休息
        叫号;
        为顾客服务;
    }
}""",

    (2009, 45, 'answerText', 0): """semaphore odd = 0;         // 控制 P1 与 P2 之间的同步
semaphore even = 0;        // 控制 P1 与 P3 之间的同步
semaphore empty = N;       // 控制生产者与消费者之间的同步（空单元数）
semaphore mutex = 1;       // 控制进程间互斥使用缓冲区

P1() {
    x = produce();                  // 生成一个数
    P(empty);                       // 判断缓冲区是否有空单元
    P(mutex);                       // 缓冲区是否被占用
    Put();                          // 把数放入缓冲区
    V(mutex);                       // 释放缓冲区
    if (x % 2 == 0) V(even);        // 偶数，向 P3 发出信号
    else V(odd);                    // 奇数，向 P2 发出信号
}

P2() {
    P(odd);                         // 收到 P1 的信号，已产生一个奇数
    P(mutex);                       // 缓冲区是否被占用
    getodd();                       // 取出奇数
    V(mutex);                       // 释放缓冲区
    V(empty);                       // 向 P1 发信号，多出一个空单元
    countodd();                     // 统计奇数个数
}

P3() {
    P(even);                        // 收到 P1 的信号，已产生一个偶数
    P(mutex);                       // 缓冲区是否被占用
    geteven();                      // 取出偶数
    V(mutex);                       // 释放缓冲区
    V(empty);                       // 向 P1 发信号，多出一个空单元
    counteven();                    // 统计偶数个数
}""",

    (2019, 41, 'answerText', 0): """void change_list(NODE *h) {
    NODE *p, *q, *r, *s;
    p = q = h;
    while (q->next != NULL) {                   // 寻找中间结点
        p = p->next;                            // p 走一步
        q = q->next;
        if (q->next != NULL) q = q->next;       // q 走两步
    }
    q = p->next;                                // p 为中间结点，q 为后半段首结点
    p->next = NULL;
    while (q != NULL) {                         // 将链表后半段逆置
        r = q->next;
        q->next = p->next;
        p->next = q;
        q = r;
    }
    s = h->next;                                // s 指向前半段第一个数据结点
    q = p->next;                                // q 指向后半段第一个数据结点
    p->next = NULL;
    while (q != NULL) {                         // 将后半段结点依次插入到前半段
        r = q->next;                            // r 指向后半段的下一个结点
        q->next = s->next;                      // 把 q 插入到 s 之后
        s->next = q;
        s = q->next;                            // s 指向下一个插入点
        q = r;
    }
}""",

    (2017, 41, 'stem', 0): """typedef struct node {
    char data[10];                              // 存储操作数或操作符
    struct node *left, *right;
} BTree;""",

    (2017, 41, 'answerText', 0): """void BtreeToE(BTree *root) {
    BtreeToExp(root, 1);                                    // 根的高度为 1
}

void BtreeToExp(BTree *root, int deep) {
    if (root == NULL) return;                               // 空结点返回
    else if (root->left == NULL && root->right == NULL)     // 叶结点：输出操作数，不加括号
        printf("%s", root->data);
    else {
        if (deep > 1) printf("(");                          // 有子表达式则加一层括号
        BtreeToExp(root->left, deep + 1);
        printf("%s", root->data);                           // 输出操作符
        BtreeToExp(root->right, deep + 1);
        if (deep > 1) printf(")");
    }
}""",

    (2014, 41, 'answerText', 0): """typedef struct BiTNode {
    int weight;
    struct BiTNode *lchild, *rchild;
} BiTNode, *BiTree;""",

    (2014, 41, 'answerText', 1): """int WPL(BiTree root) {
    return wpl_PreOrder(root, 0);
}

int wpl_PreOrder(BiTree root, int deep) {
    static int wpl = 0;                                     // 只在首次调用时初始化为 0
    if (root->lchild == NULL && root->rchild == NULL)       // 叶子结点，累积 wpl
        wpl += deep * root->weight;
    if (root->lchild != NULL)                               // 左子树不空，递归遍历
        wpl_PreOrder(root->lchild, deep + 1);
    if (root->rchild != NULL)                               // 右子树不空，递归遍历
        wpl_PreOrder(root->rchild, deep + 1);
    return wpl;
}""",

    (2014, 41, 'answerText', 2): """#define MaxSize 100                                     // 队列最大容量
int wpl_LevelOrder(BiTree root) {
    BiTree q[MaxSize];                                      // 声明队列
    int end1, end2;                                         // 队头、队尾指针
    end1 = end2 = 0;
    int wpl = 0, deep = 0;
    BiTree lastNode, newlastNode;                           // 本层 / 下一层的最后一个结点
    lastNode = root;
    newlastNode = NULL;
    q[end2++] = root;                                       // 根结点入队
    while (end1 != end2) {                                  // 队列不空则循环
        BiTree t = q[end1++];                               // 取出队头元素
        if (t->lchild == NULL && t->rchild == NULL)         // 叶子结点，统计 wpl
            wpl += deep * t->weight;
        if (t->lchild != NULL) {                            // 左孩子入队
            q[end2++] = t->lchild;
            newlastNode = t->lchild;
        }
        if (t->rchild != NULL) {                            // 右孩子入队
            q[end2++] = t->rchild;
            newlastNode = t->rchild;
        }
        if (t == lastNode) {                                // 本层最后一个结点，进入下一层
            lastNode = newlastNode;
            deep++;
        }
    }
    return wpl;
}""",

    (2015, 41, 'answerText', 0): """typedef struct node {
    int data;
    struct node *link;
} NODE, *PNODE;""",

    (2015, 41, 'answerText', 1): """void func(PNODE h, int n) {
    PNODE p = h, r;
    int *q, m;
    q = (int *)malloc(sizeof(int) * (n + 1));       // 申请 n+1 个位置的辅助空间
    for (int i = 0; i < n + 1; i++)                 // 数组元素初值置 0
        *(q + i) = 0;
    while (p->link != NULL) {
        m = p->link->data > 0 ? p->link->data : -p->link->data;
        if (*(q + m) == 0) {                        // 该结点的 data 首次出现
            *(q + m) = 1;
            p = p->link;                            // 保留
        } else {                                    // 重复出现，删除
            r = p->link;
            p->link = r->link;
            free(r);
        }
    }
}""",

    (2012, 42, 'answerText', 0): """LinkNode *Find_1stCommon(LinkList str1, LinkList str2) {
    int len1 = Length(str1), len2 = Length(str2);
    LinkNode *p, *q;
    for (p = str1; len1 > len2; len1--)                 // 使 p 所指链表与 q 的等长
        p = p->next;
    for (q = str2; len1 < len2; len2--)                 // 使 q 所指链表与 p 的等长
        q = q->next;
    while (p->next != NULL && p->next != q->next) {     // 查找共同后缀起始点
        p = p->next;                                    // 两个指针同步后移
        q = q->next;
    }
    return p->next;                                     // 返回共同后缀的起始点
}""",

    (2019, 43, 'answerText', 0): """semaphore bowl;                    // 用于协调哲学家对碗的使用
semaphore chopsticks[n];           // 用于协调哲学家对筷子的使用

for (int i = 0; i < n; i++)
    chopsticks[i] = 1;             // 每根筷子的可用数量为 1
bowl = min(n - 1, m);              // 碗的资源量 ≤ n-1，确保不死锁

CoBegin
    while (TRUE) {                 // 哲学家 i 的程序
        思考;
        P(bowl);                   // 取碗
        P(chopsticks[i]);          // 取左边筷子
        P(chopsticks[(i + 1) % n]);// 取右边筷子
        就餐;
        V(chopsticks[i]);          // 放下左边筷子
        V(chopsticks[(i + 1) % n]);// 放下右边筷子
        V(bowl);                   // 放下碗
    }
CoEnd""",

    (2017, 14, 'stem', 0): """for (i = 0; i <= 9; i++) {
    temp = 1;
    for (j = 0; j <= i; j++)
        temp *= a[j];
    sum += temp;
}""",

    (2021, 42, 'answerText', 0): """if (a[i] <= a[j]) count[j]++;
else count[i]++;""",

    (2009, 42, 'answerText', 0): """typedef int ElemType;                      // 链表数据的类型定义
typedef struct LNode {                     // 链表结点的结构定义
    ElemType data;                         // 结点数据
    struct LNode *link;                    // 结点链接指针
} LNode, *LinkList;

int Search_k(LinkList list, int k) {
    // 查找链表 list 倒数第 k 个结点，并输出该结点 data 域的值
    LinkList p = list->link, q = list->link;   // p、q 指示第一个结点
    int count = 0;
    while (p != NULL) {                        // 遍历链表直到最后一个结点
        if (count < k) count++;                // 计数：若 count < k 只移动 p
        else q = q->link;                      // 之后让 p、q 同步移动
        p = p->link;
    }
    if (count < k) return 0;                   // 查找失败返回 0
    else {                                     // 否则打印并返回 1
        printf("%d", q->data);
        return 1;
    }
}""",
}
